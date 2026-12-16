// Client requests (listing_change_requests): statuses as the team and the client see them.
// « rejected » and the team's reply come with migration 202612140002_client_request_replies.sql.

export type ClientRequestStatus = "open" | "done" | "rejected";

export const REQUEST_STATUS: Record<ClientRequestStatus, { team: string; client: string; tone: string }> = {
  open: { team: "À traiter", client: "En attente", tone: "warning" },
  done: { team: "Traitée", client: "Traitée", tone: "success" },
  rejected: { team: "Refusée", client: "Refusée", tone: "danger" },
};

export const requestStatus = (value: string) => REQUEST_STATUS[value as ClientRequestStatus] ?? REQUEST_STATUS.open;

export const REPLY_LIMITS = { max: 1000, rejectMin: 10 } as const;
