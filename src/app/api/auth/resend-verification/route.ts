import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/email";
import {
  renderTemplateString,
  resolveEmailTemplate,
  templateTextToHtml,
} from "@/lib/email-templates";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { emailSchema } from "@/lib/validation";

const GENERIC_RESEND_MSG =
  "If your account is awaiting email verification, a new verification link has been sent.";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const ipRl = await checkRateLimitDistributed(`resend-ip:${ip}`, 60, 15 * 60_000);
    if (!ipRl.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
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
    const rl = await checkRateLimitDistributed(`resend:${ip}:${email}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests for this email. Please try again later." },
        { status: 429 }
      );
    }
    const admin = createAdminClient();

    const { data: contacts } = await admin
      .from("member_contacts")
      .select("its_number")
      .eq("contact_type", "email")
      .ilike("contact_value", email);

    const itsList = (contacts || []).map((c) => c.its_number);
    if (itsList.length === 0) {
      return NextResponse.json({ success: true, message: GENERIC_RESEND_MSG });
    }

    const { data: linkedProfile } = await admin
      .from("member_profiles")
      .select("its_number, auth_user_id")
      .in("its_number", itsList)
      .not("auth_user_id", "is", null)
      .limit(1)
      .maybeSingle();

    if (!linkedProfile?.auth_user_id) {
      return NextResponse.json({ success: true, message: GENERIC_RESEND_MSG });
    }

    const { data: userRes } = await admin.auth.admin.getUserById(
      linkedProfile.auth_user_id
    );
    const user = userRes?.user;

    if (!user || user.email_confirmed_at) {
      return NextResponse.json({ success: true, message: GENERIC_RESEND_MSG });
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      request.nextUrl.origin;
    const { data: linkData } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo: `${origin}/` },
    });

    const verifyUrl = linkData?.properties?.action_link;
    if (verifyUrl) {
      const tmpl = await resolveEmailTemplate(null, "signup_email_verification");
      const vars = {
        verification_link: verifyUrl,
        its_number: linkedProfile.its_number,
      };
      await sendTransactionalEmail({
        toEmail: email,
        subject: renderTemplateString(tmpl.subject_template, vars),
        htmlContent: templateTextToHtml(
          renderTemplateString(tmpl.body_template, vars)
        ),
      });
    }

    return NextResponse.json({ success: true, message: GENERIC_RESEND_MSG });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to resend email" },
      { status: 500 }
    );
  }
}
