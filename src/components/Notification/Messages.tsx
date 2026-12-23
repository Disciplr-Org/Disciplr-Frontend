import { useState } from "react";
import { getNotificationTypeMapping } from "./notificationType";
import { formatRelativeTime } from "../../utils/relativeTime";
import { useT, type MessageKey } from "../../i18n";

const MAX_PREVIEW_LENGTH = 30;

const TYPE_LABEL_KEYS: Record<string, MessageKey> = {
  vault_created_successfully: "notifications.message.type.vault_created_successfully",
  milestone_validated: "notifications.message.type.milestone_validated",
  vault_deadline_approaching: "notifications.message.type.vault_deadline_approaching",
  funds_released: "notifications.message.type.funds_released",
  funds_redirected: "notifications.message.type.funds_redirected",
  verification_requested: "notifications.message.type.verification_requested",
  system_announcement: "notifications.message.type.system_announcement",
};

interface MessageProps {
  id: string;
  type: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  isFullPage: boolean;
  setRead: (id: string) => void;
  onDismiss: (id: string) => void;
}

export default function Message({
  id,
  type,
  title,
  message,
  timestamp,
  read,
  isFullPage,
  setRead,
  onDismiss,
}: MessageProps) {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const mapping = getNotificationTypeMapping(type);
  const Icon = mapping?.icon;
  const color = mapping?.color ?? "#667589";
  const label = t(TYPE_LABEL_KEYS[type] ?? "notifications.message.typeFallback");
  const safeTimestamp =
    typeof timestamp === "string" && timestamp.trim().length > 0
      ? timestamp
      : "";
  const timeAgo = safeTimestamp ? formatRelativeTime(safeTimestamp) : "";
  const safeTitle =
    typeof title === "string" && title.trim().length > 0
      ? title
      : t("notifications.message.untitled");
  const safeMessage = typeof message === "string" ? message : "";
  const previewMessage =
    safeMessage.length > MAX_PREVIEW_LENGTH
      ? `${safeMessage.slice(0, MAX_PREVIEW_LENGTH)}...`
      : safeMessage;

  const handleOpen = () => {
    if (typeof id !== "string" || id.length === 0) {
      return;
    }
    setIsOpen(true);
    setRead(id);
  };

  const safeId = typeof id === "string" ? id : "";
  const safeRead = Boolean(read);

  return (
    <>
      <div className="cursor-pointer w-full">
        <div className="flex gap-5">
          <Icon
            size={30}
            color={color}
            aria-label={label}
            role="img"
          />
          <div className="w-full">
            <div className="flex justify-between items-center">
              <div
                onClick={handleOpen}
                className="w-full"
              >
                <h2
                  className={`${
                    safeRead
                      ? "text-[var(--muted)]"
                      : "text-[var(--text)]"
                  } font-bold`}
                >
                  {safeTitle}
                </h2>
                <p className="text-sm text-[var(--muted)]">
                  {previewMessage}
                </p>
              </div>

              {isFullPage && (
                <button
                  type="button"
                  onClick={() => onDismiss(id)}
                  className="bg-[var(--accent)] text-[var(--accent-fg)] px-2 py-1 rounded-md"
                >
                  {t("notifications.message.delete")}
                </button>
              )}
            </div>

            <div className="flex justify-between w-full">
              <div
                className={`${
                  !safeRead ? "bg-[var(--accent)] text-[var(--accent-fg)]" : ""
                } rounded-md mb-1 px-2`}
              >
                <p className="font-bold">{safeRead ? "" : t("notifications.message.newBadge")}</p>
              </div>

              <p
                className="text-sm text-[var(--muted)]"
                data-testid="message-time-ago"
              >
                {timeAgo}
              </p>
            </div>
          </div>
        </div>
      </div>

      {isOpen && (
        <div
          className={`fixed ${
            isFullPage
              ? "w-[90%] lg:w-[40%] h-auto min-h-[40%] bg-white left-[50%] translate-x-[-50%] top-[5%]"
              : "w-full h-full bg-white left-0 top-0"
          }`}
        >
          <div className="flex justify-end p-4">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t("notifications.message.close")}
              className="bg-red-500 rounded-full text-white w-7 h-7 flex items-center justify-center hover:bg-red-600 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2"
            >
              <span aria-hidden="true">X</span>
            </button>
          </div>

          <div className="px-2">
            <h2 className="text-black font-bold text-xl">{safeTitle}</h2>
            <p className="mt-5 text-[#667589]">{safeMessage}</p>
          </div>
        </div>
      )}
    </>
  );
}
