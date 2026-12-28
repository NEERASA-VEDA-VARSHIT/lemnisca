import type { ResolvedContact } from "@/lib/domain/contact";

const SOURCE_LABEL: Record<Exclude<ResolvedContact["source"], null>, string> = {
  cell: "cell",
  experiment: "exp",
  measurement: "meas",
  owner: "owner",
};

export function ContactDisplay({ contact }: { contact: ResolvedContact }) {
  if (!contact.contactId) {
    return <span className="text-[11px] text-muted-foreground">No contact</span>;
  }

  return (
    <span className="text-[11px] text-muted-foreground">
      Ask: <span className="font-medium text-foreground">{contact.contactName ?? "Member"}</span>
      {contact.source ? ` (${SOURCE_LABEL[contact.source]})` : ""}
    </span>
  );
}
