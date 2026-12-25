"use client";

import { useEffect, useState } from "react";
import { Check, Plus, Save, Star, Trash2, User } from "lucide-react";
import { PortalShell, type FamilyContextState } from "@/components/PortalShell";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import type { MemberProfile } from "@/types/database";

export default function ProfilePage() {
  const [ctx, setCtx] = useState<FamilyContextState | null>(null);
  const [selectedIts, setSelectedIts] = useState<string>("");
  const [member, setMember] = useState<MemberProfile | null>(null);

  const [street, setStreet] = useState("");
  const [apt, setApt] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [zip, setZip] = useState("");
  const [chair, setChair] = useState(false);
  const [guest, setGuest] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [allowSecondaryContacts, setAllowSecondaryContacts] = useState(true);

  const refreshFamily = async (targetIts?: string) => {
    const res = await fetch("/api/family");
    if (!res.ok) return;
    const data: FamilyContextState = await res.json();
    setCtx(data);
    const pick =
      data.familyMembers.find((m) => m.its_number === (targetIts || selectedIts)) ||
      data.familyMembers[0];
    if (pick) {
      setSelectedIts(pick.its_number);
      setMember(pick);
      setStreet(pick.street_name || "");
      setApt(pick.apt_unit_no || "");
      setCity(pick.city || "");
      setStateCode(pick.state || "");
      setZip(pick.zip_code || "");
      setChair(Boolean(pick.chair));
      setGuest(Boolean(pick.guest));
    }
  };

  useEffect(() => {
    refreshFamily();
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setAllowSecondaryContacts(d.allow_secondary_contacts !== false);
        }
      })
      .catch(() => {});
  }, []);

  const handleSelectMember = (its: string) => {
    setSelectedIts(its);
    const found = ctx?.familyMembers.find((m) => m.its_number === its) || null;
    setMember(found);
    if (found) {
      setStreet(found.street_name || "");
      setApt(found.apt_unit_no || "");
      setCity(found.city || "");
      setStateCode(found.state || "");
      setZip(found.zip_code || "");
      setChair(Boolean(found.chair));
      setGuest(Boolean(found.guest));
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setStatusMsg(null);
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        its_number: member.its_number,
        street_name: street,
        apt_unit_no: apt,
        city,
        state: stateCode,
        zip_code: zip,
        chair,
      }),
    });
    if (res.ok) {
      setStatusMsg("Profile updated successfully.");
      refreshFamily(member.its_number);
    }
  };

  const handleAddContact = async (type: "email" | "phone") => {
    if (!member) return;
    setStatusMsg(null);
    const val = type === "email" ? newEmail : newPhone;
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        its_number: member.its_number,
        action: "add",
        contact_type: type,
        contact_value: val,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setStatusMsg(d.error || "Invalid contact");
      return;
    }
    if (type === "email") setNewEmail("");
    else setNewPhone("");
    refreshFamily(member.its_number);
  };

  const handleSetDefault = async (contactId: string, contactType: "email" | "phone") => {
    if (!member) return;
    await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        its_number: member.its_number,
        action: "set_default",
        contact_id: contactId,
        contact_type: contactType,
      }),
    });
    refreshFamily(member.its_number);
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!member) return;
    await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        its_number: member.its_number,
        action: "delete",
        contact_id: contactId,
      }),
    });
    refreshFamily(member.its_number);
  };

  return (
    <PortalShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Member Profile</h1>
            <p className="text-sm text-slate-600">
              Logical profile sections grouped by HOF ID &amp; ITS Number
            </p>
          </div>

          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-emerald-700" />
            <select
              value={selectedIts}
              onChange={(e) => handleSelectMember(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white font-medium"
            >
              {(ctx?.familyMembers || []).map((m) => (
                <option key={m.its_number} value={m.its_number}>
                  {m.first_name} {m.last_name} (ITS: {m.its_number})
                </option>
              ))}
            </select>
          </div>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{statusMsg}</span>
          </div>
        )}

        {member && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Section 1: Identity & Family */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h2 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                1. Identity &amp; Family
              </h2>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">ITS Number</span>
                  <span className="font-semibold">{member.its_number}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">HOF ID</span>
                  <span className="font-semibold">{member.hof_id}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Full Name</span>
                  <span className="font-semibold">
                    {member.title ? `${member.title} ` : ""}
                    {member.first_name} {member.middle_name || ""} {member.last_name}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">YOB / Age</span>
                  <span className="font-semibold">
                    {member.yob} ({member.age} yrs)
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block mb-1">Guest</span>
                  {ctx?.role === "admin" || ctx?.role === "super_admin" ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={guest}
                      onClick={async () => {
                        const nextVal = !guest;
                        setGuest(nextVal);
                        setStatusMsg(null);
                        const res = await fetch("/api/profile", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            its_number: member.its_number,
                            guest: nextVal,
                          }),
                        });
                        if (res.ok) {
                          setStatusMsg("Guest status updated.");
                          refreshFamily(member.its_number);
                        }
                      }}
                      className="inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                          guest ? "bg-emerald-600" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            guest ? "translate-x-4" : "translate-x-0.5"
                          }`}
                        />
                      </span>
                      <span className="text-xs font-semibold text-slate-700">
                        {guest ? "YES" : "NO"}
                      </span>
                    </button>
                  ) : (
                    <span className="font-semibold text-sm">
                      {guest ? "YES" : "NO"}
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-xs text-slate-500 block mb-1">
                    Requires Chair Seating (Elderly / Medical)
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={chair}
                    onClick={async () => {
                      const nextVal = !chair;
                      setChair(nextVal);
                      setStatusMsg(null);
                      const res = await fetch("/api/profile", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          its_number: member.its_number,
                          chair: nextVal,
                        }),
                      });
                      if (res.ok) {
                        setStatusMsg("Chair seating preference updated.");
                        refreshFamily(member.its_number);
                      }
                    }}
                    className="inline-flex items-center gap-2 cursor-pointer"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        chair ? "bg-emerald-600" : "bg-slate-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          chair ? "translate-x-4" : "translate-x-0.5"
                        }`}
                      />
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      {chair ? "YES" : "NO"}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Section 2: Community & Organization */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h2 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                2. Community &amp; Organization
              </h2>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">Organization</span>
                  <span className="font-semibold">{member.org || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Madrasa</span>
                  <span className="font-semibold">
                    {member.mdr_nm || "—"} {member.mdr_no ? `(#${member.mdr_no})` : ""}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Haafiz / Prime</span>
                  <span className="font-semibold">
                    {member.haafiz || "No"} / {member.prime || "—"}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 3: Address (Radar.com) */}
            <form
              onSubmit={handleSaveProfile}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
            >
              <h2 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                3. Address
              </h2>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Street Address
                </label>
                <AddressAutocomplete
                  value={street}
                  onChange={setStreet}
                  onSelect={(item) => {
                    setStreet(item.street || item.formattedAddress);
                    setCity(item.city);
                    setStateCode(item.state);
                    setZip(item.postalCode);
                  }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Apt/Unit</label>
                  <input
                    type="text"
                    value={apt}
                    onChange={(e) => setApt(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">State</label>
                  <input
                    type="text"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Zip</label>
                  <input
                    type="text"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                <span>Save Address</span>
              </button>
            </form>

            {/* Section 4: Multi-Email & Multi-Phone */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
              <h2 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                4. Contacts {allowSecondaryContacts ? "(1 Default Each)" : "(Default Only)"}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 text-xs">
                <div>
                  <span className="text-emerald-800 font-semibold block">
                    Default Communication Email
                  </span>
                  <span className="text-slate-800 font-medium break-all">
                    {(member.contacts || []).find(
                      (c) => c.contact_type === "email" && c.is_default
                    )?.contact_value ||
                      (member.contacts || []).find((c) => c.contact_type === "email")
                        ?.contact_value ||
                      "—"}
                  </span>
                </div>
                <div>
                  <span className="text-emerald-800 font-semibold block">
                    Default Communication Phone
                  </span>
                  <span className="text-slate-800 font-medium">
                    {(member.contacts || []).find(
                      (c) => c.contact_type === "phone" && c.is_default
                    )?.contact_value ||
                      (member.contacts || []).find((c) => c.contact_type === "phone")
                        ?.contact_value ||
                      "—"}
                  </span>
                </div>
              </div>

              {allowSecondaryContacts ? (
                <>
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">Email Addresses</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                      <div className="space-y-2">
                        {(member.contacts || [])
                          .filter((c) => c.contact_type === "email")
                          .map((c) => (
                            <div
                              key={c.id}
                              className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="truncate">{c.contact_value}</span>
                                {c.is_default && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold shrink-0">
                                    Default
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleSetDefault(c.id, "email")}
                                  title={c.is_default ? "Default Email" : "Set as Default"}
                                  className={`p-1 rounded ${
                                    c.is_default
                                      ? "text-amber-600 bg-amber-50"
                                      : "text-slate-400 hover:text-amber-600"
                                  }`}
                                >
                                  <Star className="w-3.5 h-3.5 fill-current" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteContact(c.id)}
                                  title="Delete Email"
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          value={newEmail}
                          onChange={(e) => setNewEmail(e.target.value)}
                          placeholder="Add email..."
                          className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddContact("email")}
                          title="Add Email"
                          className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2">
                    <div className="text-xs font-semibold text-slate-700">Phone Numbers</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                      <div className="space-y-2">
                        {(member.contacts || [])
                          .filter((c) => c.contact_type === "phone")
                          .map((c) => (
                            <div
                              key={c.id}
                              className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="truncate">{c.contact_value}</span>
                                {c.is_default && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold shrink-0">
                                    Default
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleSetDefault(c.id, "phone")}
                                  title={c.is_default ? "Default Phone" : "Set as Default"}
                                  className={`p-1 rounded ${
                                    c.is_default
                                      ? "text-amber-600 bg-amber-50"
                                      : "text-slate-400 hover:text-amber-600"
                                  }`}
                                >
                                  <Star className="w-3.5 h-3.5 fill-current" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteContact(c.id)}
                                  title="Delete Phone"
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="tel"
                          value={newPhone}
                          onChange={(e) => setNewPhone(e.target.value)}
                          placeholder="Add phone (10-15 digits)..."
                          className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddContact("phone")}
                          title="Add Phone"
                          className="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Secondary email and phone maintenance is currently disabled. Only default
                  contact details are maintained.
                </p>
              )}
            </div>

            {/* Section 5: Khidmat & Committees */}
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
              <h2 className="font-bold text-slate-900 border-b border-slate-100 pb-2">
                5. Khidmat, Committees &amp; Seating Eligibility
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500 block">Jaman Group</span>
                  <span className="font-semibold">{member.jaman_group || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Cooking #</span>
                  <span className="font-semibold">{member.ckng_no || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Lead</span>
                  <span className="font-semibold">{member.lead || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Roti Committee</span>
                  <span className="font-semibold">{member.roti_comm || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Masjid Safai</span>
                  <span className="font-semibold">{member.masjid_safai || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Moallima</span>
                  <span className="font-semibold">{member.moallima || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Zakeraat</span>
                  <span className="font-semibold">
                    {member.zakeraat || "—"}
                    {member.zakeraat_party ? ` (${member.zakeraat_party})` : ""}
                    {member.zakeraat_id ? ` #${member.zakeraat_id}` : ""}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Muntasebaat</span>
                  <span className="font-semibold">{member.muntasebaat || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Riba</span>
                  <span className="font-semibold">{member.riba || "—"}</span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">Momkid / Moms</span>
                  <span className="font-semibold">
                    {member.momkid || "—"} / {member.moms || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-slate-500 block">VIP Status</span>
                  <span className="font-semibold">{member.is_vip ? "Yes" : "No"}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}
