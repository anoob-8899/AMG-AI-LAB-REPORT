"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Bell,
  ChevronDown,
  ClipboardList,
  FileText,
  LayoutGrid,
  Menu,
  Search,
  Send,
  Smartphone,
  User,
  X,
  Check,
} from "lucide-react";
import { AmgLogo } from "@/components/brand/AmgLogo";
import { AvatarPortrait } from "@/components/shared/AvatarPortrait";
import { useAmgStore } from "@/context/AmgStoreContext";

export type StaffNavKey =
  | "overview"
  | "patients"
  | "queue"
  | "reports"
  | "delivery"
  | "settings";

interface StaffShellProps {
  activeNav: StaffNavKey;
  onNavigate: (nav: StaffNavKey) => void;
  onOpenReport: (reportId: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  key: StaffNavKey;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { key: "overview", label: "Overview", icon: LayoutGrid },
  { key: "patients", label: "Patients", icon: User },
  { key: "queue", label: "Report Queue", icon: ClipboardList },
  { key: "reports", label: "Lab Reports", icon: FileText },
  { key: "delivery", label: "Report Delivery", icon: Send },
];

export function StaffShell({
  activeNav,
  onNavigate,
  onOpenReport,
  children,
}: StaffShellProps) {
  const {
    isDemoMode,
    signOut,
    currentStaff,
    staffProfiles,
    setCurrentStaff,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    patients,
    reports,
    settings,
  } = useAmgStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const q = searchQuery.trim().toLowerCase();
  const matchedPatients = q
    ? patients
        .filter(
          (p) =>
            p.fullName.toLowerCase().includes(q) ||
            p.patientCode.toLowerCase().includes(q)
        )
        .slice(0, 4)
    : [];
  const matchedReports = q
    ? reports
        .filter(
          (r) =>
            r.reportCode.toLowerCase().includes(q) ||
            r.patientName.toLowerCase().includes(q) ||
            r.reportTitle.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q)
        )
        .slice(0, 5)
    : [];

  return (
    <div className="min-h-screen bg-[#F0F2F1] text-[#202928]">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        {/* Left Sidebar — Desktop */}
        <aside className="hidden w-[204px] shrink-0 flex-col justify-between px-4 py-5 lg:flex">
          <div>
            {/* Brand Lockup matching Medivista top-left */}
            <button
              type="button"
              onClick={() => onNavigate("overview")}
              className="flex items-center gap-2.5 px-1 text-left"
            >
              <AmgLogo size={30} tint={settings.logoTint} />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-[#202928]">
                  {settings.labName}
                </div>
                <div className="text-[10.5px] leading-tight text-[#64736F]">
                  {settings.subtitle}
                </div>
              </div>
            </button>

            {/* Primary Navigation */}
            <nav aria-label="Primary Sidebar" className="mt-7 space-y-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onNavigate(item.key)}
                    className={`flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-[13px] transition-colors ${
                      active
                        ? "bg-[#E5EEEB] font-medium text-[#2A736A]"
                        : "font-normal text-[#465552] hover:bg-[#E8ECEA]/70 hover:text-[#202928]"
                    }`}
                  >
                    <Icon
                      className={`h-[17px] w-[17px] shrink-0 ${
                        active ? "text-[#2A736A]" : "text-[#64736F]"
                      }`}
                      strokeWidth={1.65}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Bottom Settings Link matching Medivista reference */}
          <div className="px-3 pb-1 pt-6">
            <button
              type="button"
              onClick={() => onNavigate("settings")}
              className={`text-[12.5px] transition-colors ${
                activeNav === "settings"
                  ? "font-semibold text-[#2A736A]"
                  : "text-[#64736F] hover:text-[#202928]"
              }`}
            >
              Settings
            </button>
          </div>
        </aside>

        {/* Mobile Collapsible Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-[#123C40]/30"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-[240px] flex-col justify-between bg-[#F0F2F1] px-4 py-5 shadow-lg">
              <div>
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2.5">
                    <AmgLogo size={28} tint={settings.logoTint} />
                    <div>
                      <div className="text-[14.5px] font-semibold text-[#202928]">
                        {settings.labName}
                      </div>
                      <div className="text-[10.5px] text-[#64736F]">
                        {settings.subtitle}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded-md p-1 text-[#64736F] hover:bg-[#E5EEEB]"
                    aria-label="Close navigation"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <nav className="mt-6 space-y-1">
                  {NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          onNavigate(item.key);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex w-full items-center gap-3 rounded-[8px] px-3 py-2.5 text-[13px] ${
                          active
                            ? "bg-[#E5EEEB] font-medium text-[#2A736A]"
                            : "text-[#465552] hover:bg-[#E8ECEA]"
                        }`}
                      >
                        <Icon className="h-[17px] w-[17px]" strokeWidth={1.65} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="space-y-3 border-t border-[#E2E7E5] pt-4">
                <Link
                  href="/portal"
                  className="flex items-center gap-2 rounded-[8px] bg-[#E5EEEB] px-3 py-2 text-[12.5px] font-medium text-[#123C40]"
                >
                  <Smartphone className="h-4 w-4" strokeWidth={1.65} />
                  <span>Open Patient Portal</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate("settings");
                    setMobileMenuOpen(false);
                  }}
                  className="px-3 text-[12.5px] text-[#64736F] hover:text-[#202928]"
                >
                  Settings
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Right Main Column */}
        <div className="flex min-w-0 flex-1 flex-col px-4 pb-5 pt-3 sm:px-6 lg:pl-2 lg:pr-6">
          {/* Top Header Bar matching Medivista alignment & proportions */}
          <header className="flex h-[54px] items-center justify-between gap-4 pb-2">
            {/* Mobile Brand + Hamburger */}
            <div className="flex items-center gap-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg p-1.5 text-[#465552] hover:bg-[#E5EEEB]"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" strokeWidth={1.75} />
              </button>
              <AmgLogo size={24} tint={settings.logoTint} />
              <span className="text-[14px] font-semibold text-[#202928]">
                {settings.labName}
              </span>
            </div>

            <div className="hidden lg:block" />

            {/* Right Header Icons & Staff Profile */}
            <div className="flex items-center gap-4">
              {/* Search Icon */}
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  setNotifOpen(false);
                  setProfileOpen(false);
                }}
                className="rounded-full p-1.5 text-[#374643] transition-colors hover:bg-[#E5EEEB]"
                aria-label="Search patients and reports"
                title="Search patients and reports"
              >
                <Search className="h-[18px] w-[18px]" strokeWidth={1.65} />
              </button>

              {/* Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setProfileOpen(false);
                    setSearchOpen(false);
                  }}
                  className="relative rounded-full p-1.5 text-[#374643] transition-colors hover:bg-[#E5EEEB]"
                  aria-label="Notifications"
                  title="Notifications"
                >
                  <Bell className="h-[18px] w-[18px]" strokeWidth={1.65} />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-[6px] w-[6px] rounded-full bg-[#388E83]" />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-10 z-40 w-[320px] rounded-[12px] border border-[#E2E7E5] bg-[#F8F9F8] p-3 shadow-subtle">
                    <div className="mb-2 flex items-center justify-between border-b border-[#EAECEB] pb-2">
                      <span className="text-[13px] font-semibold text-[#202928]">
                        Notifications
                      </span>
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-[11.5px] font-medium text-[#388E83] hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-[260px] space-y-2 overflow-y-auto">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            markNotificationRead(n.id);
                            if (n.reportId) onOpenReport(n.reportId);
                            setNotifOpen(false);
                          }}
                          className={`flex w-full items-start gap-2.5 rounded-[8px] p-2 text-left transition-colors hover:bg-[#E5EEEB]/60 ${
                            n.read ? "opacity-70" : "bg-white"
                          }`}
                        >
                          <span
                            className="mt-1 h-4 w-[3px] shrink-0 rounded-full bg-[#388E83]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-medium text-[#202928]">
                              {n.title}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-snug text-[#64736F]">
                              {n.message}
                            </div>
                            <div className="mt-1 text-[10px] text-[#869490]">
                              {n.timestamp}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Staff Profile Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((v) => !v);
                    setNotifOpen(false);
                    setSearchOpen(false);
                  }}
                  className="flex items-center gap-2.5 rounded-full py-0.5 pl-0.5 pr-1.5 transition-colors hover:bg-[#E5EEEB]/70"
                >
                  <AvatarPortrait
                    name={currentStaff.name}
                    initials={currentStaff.initials}
                    size={34}
                    tone="staff"
                  />
                  <div className="hidden text-left sm:block">
                    <div className="text-[12.5px] font-semibold leading-tight text-[#202928]">
                      {currentStaff.name}
                    </div>
                    <div className="text-[11px] leading-tight text-[#64736F]">
                      {currentStaff.roleTitle}
                    </div>
                  </div>
                  <ChevronDown
                    className="h-3.5 w-3.5 text-[#64736F]"
                    strokeWidth={1.75}
                  />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 top-11 z-40 w-[260px] rounded-[12px] border border-[#E2E7E5] bg-[#F8F9F8] p-2.5 shadow-subtle">
                    {isDemoMode ? (
                      <>
                        <div className="px-2 pb-2 text-[11px] font-medium uppercase tracking-wider text-[#869490]">
                          Switch Staff Profile
                        </div>
                        <div className="space-y-1">
                          {staffProfiles.map((staff) => (
                            <button
                              key={staff.id}
                              type="button"
                              onClick={() => {
                                setCurrentStaff(staff.id);
                                setProfileOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-left text-[12px] transition-colors ${
                                currentStaff.id === staff.id
                                  ? "bg-[#E5EEEB] font-medium text-[#123C40]"
                                  : "hover:bg-white"
                              }`}
                            >
                              <div>
                                <div className="text-[#202928]">{staff.name}</div>
                                <div className="text-[10.5px] text-[#64736F]">
                                  {staff.roleTitle}
                                </div>
                              </div>
                              {currentStaff.id === staff.id && (
                                <Check className="h-3.5 w-3.5 text-[#388E83]" />
                              )}
                            </button>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="px-2 pb-1">
                        <div className="text-[12.5px] font-semibold text-[#202928]">
                          {currentStaff.name}
                        </div>
                        <div className="text-[11px] text-[#64736F]">
                          {currentStaff.roleTitle}
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] text-[#869490]">
                          {currentStaff.email}
                        </div>
                      </div>
                    )}

                    <div className="my-2 border-t border-[#EAECEB]" />

                    <Link
                      href="/portal"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12px] font-medium text-[#2A736A] hover:bg-[#E5EEEB]"
                    >
                      <Smartphone className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>Open Patient Mobile Portal</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        onNavigate("settings");
                        setProfileOpen(false);
                      }}
                      className="mt-0.5 flex w-full items-center rounded-[8px] px-2.5 py-2 text-left text-[12px] text-[#465552] hover:bg-white"
                    >
                      Laboratory Settings
                    </button>

                    {!isDemoMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void signOut();
                        }}
                        className="mt-1 flex w-full items-center rounded-[8px] px-2.5 py-2 text-left text-[12px] font-medium text-[#123C40] hover:bg-[#E5EEEB]"
                      >
                        Sign Out
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Expandable Global Search Bar */}
          {searchOpen && (
            <div className="mb-3 rounded-[10px] border border-[#DCE3E0] bg-[#F8F9F8] p-3 shadow-card">
              <div className="flex items-center gap-2.5">
                <Search className="h-4 w-4 text-[#64736F]" strokeWidth={1.75} />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by patient name, patient ID, report ID, or test panel..."
                  className="w-full bg-transparent text-[13px] text-[#202928] placeholder-[#869490] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchOpen(false);
                  }}
                  className="rounded p-1 text-[#64736F] hover:bg-[#E5EEEB]"
                  aria-label="Close search"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {q && (
                <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#EAECEB] pt-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#869490]">
                      Reports ({matchedReports.length})
                    </div>
                    {matchedReports.length === 0 ? (
                      <div className="text-[12px] text-[#64736F]">No matching reports.</div>
                    ) : (
                      <div className="space-y-1">
                        {matchedReports.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              onOpenReport(r.id);
                              setSearchOpen(false);
                            }}
                            className="flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] hover:bg-[#E5EEEB]"
                          >
                            <span className="truncate font-medium text-[#202928]">
                              {r.patientName} · {r.reportTitle}
                            </span>
                            <span className="ml-2 shrink-0 text-[11px] text-[#64736F]">
                              {r.reportCode}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#869490]">
                      Patients ({matchedPatients.length})
                    </div>
                    {matchedPatients.length === 0 ? (
                      <div className="text-[12px] text-[#64736F]">No matching patients.</div>
                    ) : (
                      <div className="space-y-1">
                        {matchedPatients.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              onNavigate("patients");
                              setSearchOpen(false);
                            }}
                            className="flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] hover:bg-[#E5EEEB]"
                          >
                            <span className="font-medium text-[#202928]">{p.fullName}</span>
                            <span className="text-[11px] text-[#64736F]">{p.patientCode}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Main Workspace Area */}
          <main className="flex-1">{children}</main>
        </div>
      </div>
    </div>
  );
}
