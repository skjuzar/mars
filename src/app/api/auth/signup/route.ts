import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { emailSchema, normalizePhone, phoneSchema } from "@/lib/validation";

const GENERIC_SIGNUP_ERROR =
  "Unable to complete sign-up with the provided details. Please verify your information or contact an Admin.";

/**
 * Hybrid Closed-Loop Sign-Up:
 * 1) Email exists in member_contacts -> verifies unclaimed profile, creates unconfirmed user,
 *    and sends verification email link so inbox ownership is proven before sign-in.
 * 2) Email NOT in member_contacts -> if valid unclaimed ITS Number is provided, creates a disabled
 *    auth user and queues a Pending Sign-Up for Super Admin approval (never overwrites auth_user_id).
 */
export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const ipRl = await checkRateLimitDistributed(`signup-ip:${ip}`, 100, 15 * 60_000);
    if (!ipRl.allowed) {
      return NextResponse.json(
        { error: "Too many sign-up attempts. Please try again later." },
        { status: 429 }
      );
    }

    const body = await request.json();
    const parsedEmail = emailSchema.safeParse(body.email);
    if (!parsedEmail.success) {
      return NextResponse.json(
        { error: parsedEmail.error.errors[0].message },
        { status: 400 }
      );
    }

    const email = parsedEmail.data;
    const rl = await checkRateLimitDistributed(`signup:${ip}:${email}`, 10, 15 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many sign-up attempts for this email. Please try again later." },
        { status: 429 }
      );
    }
    const password = String(body.password || "");
    const itsNumber = body.itsNumber ? String(body.itsNumber).trim() : null;

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    // 1. Check if email exists in member_contacts
    const { data: contacts, error: contactErr } = await admin
      .from("member_contacts")
      .select("its_number")
      .eq("contact_type", "email")
      .ilike("contact_value", email);

    if (contactErr) {
      return NextResponse.json({ error: contactErr.message }, { status: 500 });
    }

    let matchedItsNumbers = (contacts || []).map((c) => c.its_number);

    // Path 1: Email is known in the community directory
    if (matchedItsNumbers.length > 0) {
      if (itsNumber) {
        if (!matchedItsNumbers.includes(itsNumber)) {
          return NextResponse.json({ error: GENERIC_SIGNUP_ERROR }, { status: 400 });
        }
        matchedItsNumbers = [itsNumber];
      }

      // Only link unclaimed profiles (auth_user_id IS NULL)
      const { data: unclaimedProfiles } = await admin
        .from("member_profiles")
        .select("its_number")
        .in("its_number", matchedItsNumbers)
        .is("auth_user_id", null);

      const unclaimedIts = (unclaimedProfiles || []).map((p) => p.its_number);
      if (unclaimedIts.length === 0) {
        return NextResponse.json({ error: GENERIC_SIGNUP_ERROR }, { status: 400 });
      }

      const origin =
        process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
        request.nextUrl.origin;
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: "signup",
        email,
        password,
        options: { redirectTo: `${origin}/` },
      });

      if (linkErr || !linkData?.user) {
        return NextResponse.json({ error: GENERIC_SIGNUP_ERROR }, { status: 400 });
      }

      await admin
        .from("member_profiles")
        .update({ auth_user_id: linkData.user.id })
        .in("its_number", unclaimedIts)
        .is("auth_user_id", null);

      const verifyUrl = linkData.properties?.action_link;
      if (verifyUrl) {
        const tmpl = await resolveEmailTemplate(null, "signup_email_verification");
        const vars = {
          verification_link: verifyUrl,
          its_number: unclaimedIts[0] || "",
        };
        await sendTransactionalEmail({
          toEmail: email,
          subject: renderTemplateString(tmpl.subject_template, vars),
          htmlContent: templateTextToHtml(
            renderTemplateString(tmpl.body_template, vars)
          ),
        });
      }

      return NextResponse.json({
        success: true,
        message:
          "Account created! Please check your email and click the verification link before signing in.",
      });
    }

    // Path 2: Email NOT in member_contacts
    if (!itsNumber) {
      return NextResponse.json(
        {
          code: "GUEST_REGISTRATION_REQUIRED",
          error:
            "Your email is not in the directory. Please enter your ITS Number (and Guest details if you are a new Guest) to register.",
        },
        { status: 400 }
      );
    }

    const { data: targetMember } = await admin
      .from("member_profiles")
      .select("its_number, auth_user_id")
      .eq("its_number", itsNumber)
      .maybeSingle();

    if (targetMember && targetMember.auth_user_id) {
      return NextResponse.json({ error: GENERIC_SIGNUP_ERROR }, { status: 400 });
    }

    const isNewGuest = !targetMember;
    let guestPayload: {
      is_guest: boolean;
      first_name?: string;
      middle_name?: string;
      last_name?: string;
      hof_id?: string;
      phone?: string;
      yob?: number;
      chair?: boolean;
    } = { is_guest: false };

    if (isNewGuest) {
      if (body.isGuest !== true) {
        return NextResponse.json(
          {
            code: "GUEST_REGISTRATION_REQUIRED",
            error:
              "Your Email and ITS Number are not in our directory. Please complete the Guest Registration fields below to submit for Super Admin approval.",
          },
          { status: 400 }
        );
      }

      const firstName = String(body.first_name || "").trim();
      const middleName = String(body.middle_name || "").trim();
      const lastName = String(body.last_name || "").trim();
      const hofId = String(body.hof_id || "").trim();
      const phoneRaw = String(body.phone || "").trim();
      const yobNum = Number(body.yob);
      const chair = Boolean(body.chair);

      if (!firstName || !middleName || !lastName || !hofId) {
        return NextResponse.json(
          {
            error:
              "First Name, Middle Name, Last Name, ITS Number, and HOF ID are all required for Guest registration.",
          },
          { status: 400 }
        );
      }

      const parsedPhone = phoneSchema.safeParse(phoneRaw);
      if (!parsedPhone.success) {
        return NextResponse.json(
          { error: parsedPhone.error.errors[0].message },
          { status: 400 }
        );
      }

      if (!Number.isInteger(yobNum) || yobNum < 1900 || yobNum > 2100) {
        return NextResponse.json(
          { error: "Please enter a valid Year of Birth (1900–2100)." },
          { status: 400 }
        );
      }

      const { data: existingPending } = await admin
        .from("pending_signups")
        .select("id")
        .eq("status", "pending")
        .or(`its_number.eq.${itsNumber},email.ilike.${email}`)
        .limit(1);

      if (existingPending && existingPending.length > 0) {
        return NextResponse.json(
          {
            error:
              "A registration request for this ITS Number or Email is already pending Super Admin approval.",
          },
          { status: 409 }
        );
      }

      guestPayload = {
        is_guest: true,
        first_name: firstName,
        middle_name: middleName,
        last_name: lastName,
        hof_id: hofId,
        phone: normalizePhone(phoneRaw),
        yob: yobNum,
        chair,
      };
    }

    // Create disabled auth user (banned until Super Admin approves)
    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      ban_duration: "876000h",
    });

    if (authErr || !authData.user) {
      return NextResponse.json({ error: GENERIC_SIGNUP_ERROR }, { status: 400 });
    }

    const { error: pendingErr } = await admin.from("pending_signups").insert({
      email,
      its_number: itsNumber,
      auth_user_id: authData.user.id,
      status: "pending",
      ...guestPayload,
    });

    if (pendingErr) {
      await admin.auth.admin.deleteUser(authData.user.id);
      return NextResponse.json({ error: pendingErr.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      pendingApproval: true,
      message: isNewGuest
        ? "Your Guest registration has been submitted to the Admin for approval before you can sign in."
        : "Your email is not in the directory yet. Your sign-up request has been sent to the Super Admin for approval before you can sign in.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sign-up failed" },
      { status: 500 }
    );
  }
}
