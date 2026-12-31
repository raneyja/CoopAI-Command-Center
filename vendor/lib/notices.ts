export function noticeText(code: string) {
  if (code === "need-customer-admin") return "This customer needs an admin.";
  if (code === "need-first-admin") return "The first invite needs an admin.";
  if (code === "vendor-held") return "CoopAI made that change.";
  if (code === "person-suspended") return "That person is suspended.";
  if (code === "seats-used") return "The seats are used.";
  if (code === "seats-cut") return "The seats already used cannot be cut.";
  if (code === "invite-saved") return "The invite was saved and the email did not send.";
  if (code === "dup-invite") return "That invite is already on this customer.";
  if (code === "dup-person") return "That person is already on a customer.";
  if (code === "dup-customer") return "That person already belongs to another customer.";
  if (code === "founder-only") return "Only the founder can change the team.";
  if (code === "need-company-name") return "Enter the customer name.";
  if (code === "bad-seats") return "Enter the seat count.";
  if (code === "bad-date") return "Enter the date.";
  if (code === "bad-status") return "Choose Active, Suspended, or Ended.";
  if (code === "unreachable") return "The customer app cannot be reached.";
  return "That change did not save.";
}
