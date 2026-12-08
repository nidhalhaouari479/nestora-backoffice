// Shared by server code and client components of the client portal (no server imports here).

// States the client may switch between from the house page; drafts and archived houses stay with the team.
export const CLIENT_HOUSE_STATES = [
  { value: "published", label: "Disponible", hint: "Visible par les étudiants" },
  { value: "unavailable", label: "Non disponible", hint: "Masquée aux étudiants" },
  { value: "rented", label: "Louée", hint: "Masquée aux étudiants" },
] as const;
export type ClientHouseState = (typeof CLIENT_HOUSE_STATES)[number]["value"];
export const isClientHouseState = (value: string): value is ClientHouseState => CLIENT_HOUSE_STATES.some((state) => state.value === value);
