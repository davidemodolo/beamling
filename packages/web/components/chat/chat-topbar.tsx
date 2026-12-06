"use client";

import { ActionMenu, type MenuAction } from "../ui/action-menu";
import { Icon } from "../ui/icon";
import { UserAvatar } from "../user-avatar";
import type { User } from "@/lib/types";

/** The chat header: conversation title and mode/model/provider line, export and the account button. */
export function ChatTopbar(props: {
  title: string;
  subtitle: string;
  user: User | null;
  onOpenSidebar: () => void;
  onOpenSettings: () => void;
  /** Export and print, once the chat has an answer. */
  exportActions?: MenuAction[];
}) {
  const { title, subtitle, user, onOpenSidebar, onOpenSettings, exportActions } = props;
  return (
    <header className="topbar">
      <button type="button" className="btn btn-ghost btn-icon mobile-only" onClick={onOpenSidebar} aria-label="Open conversations">
        <Icon name="menu" size={18} />
      </button>
      <div className="topbar-title">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
      <div className="topbar-actions">
        {exportActions?.length ? <ActionMenu label="Export chat" icon="download" actions={exportActions} /> : null}
        <button type="button" className="avatar-button" onClick={onOpenSettings} aria-label="Open settings">
          <UserAvatar name={user?.name} email={user?.email} avatarUrl={user?.avatarUrl} />
        </button>
      </div>
    </header>
  );
}
