// [Codex] Preserve account selection and delegated boundaries in the optional role editor.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Api } from "../../src/api";
import { MemberRoles } from "../../src/MemberRoles";

// jsdom doesn't implement the native dialog lifecycle.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
}
async function show(delegated = false) {
  const people = Array.from({ length: 151 }, (_, i) => ({
    id: "account-" + i,
    name: "Staff " + i,
    roleId: i ? "employee" : "native",
    writable: true,
  }));
  const roles = [
    { id: "employee", name: "Employee", permissions: [] },
    { id: "enterprise", name: "Enterprise administrator", permissions: ["rolesAdmin"] },
  ];
  const roleTools = vi.fn().mockResolvedValue({ people, roles, delegated, version: 1, defaultId: "employee" });
  const view = render(<MemberRoles mode="admin" api={{ roleTools } as unknown as Api} onClose={() => {}} />);
  await screen.findByRole("searchbox");
  expect(roleTools).toHaveBeenCalledWith(undefined, "/api/member-roles?view=roles");
  return view;
}

it("paginates members and filters across pages by name, ID and role without offering an admin default", async () => {
  const view = await show();
  expect(view.container.querySelectorAll(".mr-row")).toHaveLength(20);
  expect(screen.queryByText("Staff 20")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("Staff 20")).toBeTruthy();
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: " STAFF １５０ " } });
  expect(screen.getByText("Staff 150")).toBeTruthy();
  fireEvent.change(search, { target: { value: "account-149" } });
  expect(screen.getByText("Staff 149")).toBeTruthy();
  fireEvent.change(view.container.querySelector(".mr-search select")!, { target: { value: "native" } });
  expect(view.container.querySelectorAll(".mr-row")).toHaveLength(0);
  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getByText("Staff 0")).toBeTruthy();
  expect(within(screen.getByLabelText("Default for new members")).queryByText("Enterprise administrator")).toBeNull();
  expect(view.container.querySelector('.mr-row option[value="enterprise"]')).toBeTruthy();
  view.unmount();
});

it("keeps admin roles out of delegated editing and requires task visibility for cancellation", async () => {
  const view = await show(true);
  expect(view.container.querySelector('option[value="enterprise"]')).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Roles" }));
  expect(view.container.querySelector('input[value="rolesAdmin"]')).toBeNull();
  const read = screen.getByLabelText("View tasks"),
    cancel = screen.getByLabelText("Cancel tasks");
  fireEvent.click(cancel);
  expect(read).toBeChecked();
  fireEvent.click(read);
  expect(cancel).not.toBeChecked();
  view.unmount();
});
