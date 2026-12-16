import { ticketInput, titleInput } from "@jejak/shared/entries";

const messages = {
  title: "Give the task a short name.",
  ticket: "No spaces, up to 50 characters, or leave it empty.",
};

export function validateTitleAndTicket(title: string, ticket: string): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!titleInput.safeParse(title).success) {
    errors.title = messages.title;
  }

  if (!ticketInput.safeParse(ticket).success) {
    errors.ticket = messages.ticket;
  }

  return errors;
}
