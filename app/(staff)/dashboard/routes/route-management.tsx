"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import {
  activateRouteAction,
  createRouteAction,
  deactivateRouteAction,
  deleteRouteAction,
  reorderRoutesAction,
  updateRouteAction,
  type RouteActionError,
  type RouteActionResult,
} from "@/app/actions/routes";
import type { RouteView } from "@/app/lib/routes/service";

type RouteStatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type Confirmation =
  | { kind: "status"; route: RouteView; active: boolean }
  | { kind: "delete"; route: RouteView };

const errorMessages: Record<RouteActionError, string> = {
  INVALID_INPUT: "Check the route details and try again.",
  NOT_FOUND: "The route could not be found. Refresh the list and try again.",
  DUPLICATE_NAME: "A route with that name already exists.",
  HAS_SUBSCRIBERS: "Routes with subscribers cannot be deleted.",
  INVALID_ORDER: "The route order changed. Refresh the list and try again.",
  CONCURRENT_CHANGE: "Routes changed while you were editing. Refresh and try again.",
  DATABASE_ERROR: "Could not save the route. Try again.",
};

const inputClass =
  "h-11 w-full rounded border border-[#cbd4ce] bg-white px-3 text-sm outline-none focus:border-[#14734b] focus:ring-2 focus:ring-[#14734b]/10";

export function filterRoutes(
  routes: RouteView[],
  search: string,
  status: RouteStatusFilter
) {
  const query = search.trim().toLowerCase();
  return routes.filter((route) => {
    const matchesSearch =
      query === "" ||
      route.name.toLowerCase().includes(query) ||
      (route.description?.toLowerCase().includes(query) ?? false);
    const matchesStatus =
      status === "ALL" ||
      (status === "ACTIVE" ? route.active : !route.active);
    return matchesSearch && matchesStatus;
  });
}

export function moveRoute(
  routes: RouteView[],
  routeId: string,
  direction: -1 | 1
): RouteView[] {
  const index = routes.findIndex((route) => route.id === routeId);
  const destination = index + direction;
  if (index < 0 || destination < 0 || destination >= routes.length) return routes;

  const reordered = [...routes];
  [reordered[index], reordered[destination]] = [
    reordered[destination],
    reordered[index],
  ];
  return reordered;
}

export function RouteManagement({
  initialRoutes,
}: {
  initialRoutes: RouteView[];
}) {
  const [routes, setRoutes] = useState(initialRoutes);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<RouteStatusFilter>("ALL");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startPending] = useTransition();

  const visibleRoutes = useMemo(
    () => filterRoutes(routes, search, status),
    [routes, search, status]
  );
  const canReorder = search.trim() === "" && status === "ALL";
  const editingRoute = routes.find((route) => route.id === editingId) ?? null;

  function runMutation<T>(
    operation: () => Promise<RouteActionResult<T>>,
    onSuccess: (data: T) => void,
    successMessage: string
  ) {
    setError(null);
    setMessage(null);
    setFieldErrors({});
    startPending(async () => {
      try {
        const result = await operation();
        if (result.success) {
          onSuccess(result.data);
          setMessage(successMessage);
        } else {
          setError(errorMessages[result.error]);
          setFieldErrors(result.fieldErrors ?? {});
        }
      } catch (unexpectedError) {
        console.error("[routes] Route management action failed.", unexpectedError);
        setError("Could not complete the route request. Refresh and try again.");
      }
    });
  }

  function createRoute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form).entries());
    runMutation(
      () => createRouteAction(input),
      (created) => {
        setRoutes((current) =>
          [...current, created].sort((left, right) => left.sortOrder - right.sortOrder)
        );
        form.reset();
      },
      "Route created."
    );
  }

  function updateRoute(event: FormEvent<HTMLFormElement>, route: RouteView) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget).entries());
    runMutation(
      () => updateRouteAction({ ...input, id: route.id }),
      (updated) => {
        setRoutes((current) =>
          current.map((item) => (item.id === updated.id ? updated : item))
        );
        setEditingId(null);
      },
      "Route updated."
    );
  }

  function confirmChange() {
    if (!confirmation) return;
    const currentConfirmation = confirmation;
    if (currentConfirmation.kind === "delete") {
      runMutation(
        () => deleteRouteAction({ id: currentConfirmation.route.id }),
        () => {
          setRoutes((current) =>
            current.filter((route) => route.id !== currentConfirmation.route.id)
          );
          setConfirmation(null);
        },
        "Empty route deleted."
      );
      return;
    }

    const { route, active } = currentConfirmation;
    const action = active ? activateRouteAction : deactivateRouteAction;
    runMutation(
      () => action({ id: route.id }),
      (updated) => {
        setRoutes((current) =>
          current.map((item) => (item.id === updated.id ? updated : item))
        );
        setConfirmation(null);
      },
      active ? "Route activated." : "Route deactivated."
    );
  }

  function reorder(route: RouteView, direction: -1 | 1) {
    const reordered = moveRoute(routes, route.id, direction);
    if (reordered === routes) return;
    runMutation(
      () => reorderRoutesAction({ routeIds: reordered.map((item) => item.id) }),
      setRoutes,
      "Route order updated."
    );
  }

  return (
    <div>
      <section
        aria-labelledby="create-route-heading"
        className="rounded border border-[#dce4de] bg-white p-5 sm:p-6"
      >
        <h2 className="text-base font-semibold text-[#15251d]" id="create-route-heading">
          Create route
        </h2>
        <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={createRoute}>
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor="route-name">
              Route name
            </label>
            <input
              aria-describedby={fieldErrors.name?.length ? "route-name-error" : undefined}
              aria-invalid={Boolean(fieldErrors.name?.length)}
              className={inputClass}
              id="route-name"
              maxLength={255}
              name="name"
              required
            />
            <FieldError id="route-name-error" messages={fieldErrors.name} />
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor="route-description">
              Description <span className="font-normal text-[#77857d]">(optional)</span>
            </label>
            <textarea
              aria-describedby={fieldErrors.description?.length ? "route-description-error" : undefined}
              aria-invalid={Boolean(fieldErrors.description?.length)}
              className={`${inputClass} h-11 resize-y py-3`}
              id="route-description"
              maxLength={10_000}
              name="description"
              rows={1}
            />
            <FieldError id="route-description-error" messages={fieldErrors.description} />
          </div>
          <div className="sm:col-span-2">
            <button
              className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white hover:bg-[#0e5c3b] disabled:cursor-wait disabled:opacity-60"
              disabled={pending}
              type="submit"
            >
              {pending ? "Saving..." : "Create route"}
            </button>
          </div>
        </form>
      </section>

      {message && (
        <p aria-live="polite" className="mt-4 rounded border border-[#bdd8c7] bg-[#eef7f1] px-3 py-2.5 text-sm text-[#126d47]" role="status">
          {message}
        </p>
      )}
      {error && (
        <p aria-live="polite" className="mt-4 rounded border border-[#edcbbf] bg-[#fff5ef] px-3 py-2.5 text-sm text-[#8d4633]" role="alert">
          {error}
        </p>
      )}

      <section aria-labelledby="route-directory-heading" className="mt-8">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-[#15251d]" id="route-directory-heading">
            Generator routes
          </h2>
          <p className="mt-1 text-sm text-[#637168]">
            Search, update, and order routes. Routes with subscribers cannot be deleted.
          </p>
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(220px,1fr)_200px]">
          <div>
            <label className="sr-only" htmlFor="route-search">Search routes</label>
            <input
              className={inputClass}
              id="route-search"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by route name or details"
              type="search"
              value={search}
            />
          </div>
          <div>
            <label className="sr-only" htmlFor="route-status">Filter by status</label>
            <select
              className={inputClass}
              id="route-status"
              onChange={(event) => {
                const nextStatus = event.target.value;
                if (nextStatus === "ALL" || nextStatus === "ACTIVE" || nextStatus === "INACTIVE") {
                  setStatus(nextStatus);
                }
              }}
              value={status}
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>
        </div>

        {routes.length === 0 ? (
          <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-10 text-center">
            <p className="text-sm font-semibold text-[#34483d]">No routes configured</p>
            <p className="mt-1 text-sm text-[#77857d]">Create a route above to start organizing subscribers.</p>
          </div>
        ) : visibleRoutes.length === 0 ? (
          <div className="rounded border border-dashed border-[#cfdad3] bg-[#f8faf8] px-6 py-10 text-center">
            <p className="text-sm font-semibold text-[#34483d]">No matching routes</p>
            <p className="mt-1 text-sm text-[#77857d]">Try a different search or status filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded border border-[#dce4de] bg-white">
            <table className="w-full min-w-[860px] border-collapse text-left">
              <thead className="bg-[#eef3ef] text-[11px] font-bold tracking-[0.08em] text-[#627269]">
                <tr>
                  <th className="px-4 py-3">ORDER</th>
                  <th className="px-4 py-3">ROUTE</th>
                  <th className="px-4 py-3">DESCRIPTION</th>
                  <th className="px-4 py-3">SUBSCRIBERS</th>
                  <th className="px-4 py-3">STATUS</th>
                  <th className="px-4 py-3">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ee]">
                {visibleRoutes.map((route) => (
                  <tr key={route.id}>
                    <td className="px-4 py-4 text-sm text-[#637168]">
                      <div className="flex items-center gap-1">
                        <span className="mr-1">{route.sortOrder}</span>
                        <button
                          aria-label={`Move ${route.name} up`}
                          className="h-8 w-8 rounded border border-[#dce4de] text-sm font-bold text-[#52655b] disabled:opacity-40"
                          disabled={pending || !canReorder || routes[0]?.id === route.id}
                          onClick={() => reorder(route, -1)}
                          title={canReorder ? "Move up" : "Clear filters to reorder routes"}
                          type="button"
                        >
                          ↑
                        </button>
                        <button
                          aria-label={`Move ${route.name} down`}
                          className="h-8 w-8 rounded border border-[#dce4de] text-sm font-bold text-[#52655b] disabled:opacity-40"
                          disabled={pending || !canReorder || routes[routes.length - 1]?.id === route.id}
                          onClick={() => reorder(route, 1)}
                          title={canReorder ? "Move down" : "Clear filters to reorder routes"}
                          type="button"
                        >
                          ↓
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-[#1b2d22]">{route.name}</td>
                    <td className="max-w-64 truncate px-4 py-4 text-sm text-[#52655b]" title={route.description ?? undefined}>
                      {route.description || "No description"}
                    </td>
                    <td className="px-4 py-4 text-sm text-[#52655b]">{route.subscriberCount}</td>
                    <td className="px-4 py-4">
                      <RouteStatusBadge active={route.active} />
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          className="h-8 rounded border border-[#cbd4ce] px-3 text-xs font-semibold text-[#34483d] disabled:opacity-60"
                          disabled={pending}
                          onClick={() => {
                            setFieldErrors({});
                            setEditingId(route.id);
                          }}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          className={`h-8 rounded border px-3 text-xs font-semibold disabled:opacity-60 ${route.active ? "border-[#cbd4ce] text-[#52655b]" : "border-[#126d47] text-[#126d47]"}`}
                          disabled={pending}
                          onClick={() =>
                            setConfirmation({
                              kind: "status",
                              route,
                              active: !route.active,
                            })
                          }
                          type="button"
                        >
                          {route.active ? "Deactivate" : "Activate"}
                        </button>
                        {route.subscriberCount === 0 ? (
                          <button
                            className="h-8 rounded border border-[#d8bdb2] px-3 text-xs font-semibold text-[#8d4633] disabled:opacity-60"
                            disabled={pending}
                            onClick={() => setConfirmation({ kind: "delete", route })}
                            type="button"
                          >
                            Delete
                          </button>
                        ) : (
                          <span className="self-center text-xs text-[#77857d]">In use</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editingRoute && (
        <EditRouteDialog
          fieldErrors={fieldErrors}
          pending={pending}
          route={editingRoute}
          onCancel={() => {
            setEditingId(null);
            setFieldErrors({});
          }}
          onSubmit={updateRoute}
        />
      )}

      {confirmation && (
        <ConfirmationDialog
          confirmation={confirmation}
          pending={pending}
          onCancel={() => setConfirmation(null)}
          onConfirm={confirmChange}
        />
      )}
    </div>
  );
}

function EditRouteDialog({
  fieldErrors,
  onCancel,
  onSubmit,
  pending,
  route,
}: {
  fieldErrors: Record<string, string[]>;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>, route: RouteView) => void;
  pending: boolean;
  route: RouteView;
}) {
  return (
    <div
      aria-labelledby="edit-route-title"
      aria-modal="true"
      className="fixed inset-0 z-50 grid place-items-center bg-[#15251d]/35 px-4"
      role="dialog"
    >
      <form
        className="w-full max-w-lg rounded border border-[#dce4de] bg-white p-5 shadow-xl sm:p-6"
        onSubmit={(event) => onSubmit(event, route)}
      >
        <h2 className="text-lg font-semibold text-[#15251d]" id="edit-route-title">Edit route</h2>
        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={`edit-route-name-${route.id}`}>
              Route name
            </label>
            <input
              aria-describedby={fieldErrors.name?.length ? "edit-route-name-error" : undefined}
              aria-invalid={Boolean(fieldErrors.name?.length)}
              className={inputClass}
              defaultValue={route.name}
              id={`edit-route-name-${route.id}`}
              maxLength={255}
              name="name"
              required
            />
            <FieldError id="edit-route-name-error" messages={fieldErrors.name} />
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#34483d]" htmlFor={`edit-route-description-${route.id}`}>
              Description
            </label>
            <textarea
              aria-describedby={fieldErrors.description?.length ? "edit-route-description-error" : undefined}
              aria-invalid={Boolean(fieldErrors.description?.length)}
              className={`${inputClass} min-h-24 resize-y py-3`}
              defaultValue={route.description ?? ""}
              id={`edit-route-description-${route.id}`}
              maxLength={10_000}
              name="description"
            />
            <FieldError id="edit-route-description-error" messages={fieldErrors.description} />
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]"
            disabled={pending}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="h-10 rounded bg-[#126d47] px-4 text-sm font-semibold text-white disabled:opacity-60"
            disabled={pending}
            type="submit"
          >
            {pending ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmationDialog({
  confirmation,
  onCancel,
  onConfirm,
  pending,
}: {
  confirmation: Confirmation;
  onCancel: () => void;
  onConfirm: () => void;
  pending: boolean;
}) {
  const deleting = confirmation.kind === "delete";
  const route = confirmation.route;
  const title = deleting
    ? "Delete this empty route?"
    : confirmation.active
      ? "Activate this route?"
      : "Deactivate this route?";
  const description = deleting
    ? `${route.name} will be permanently removed. Only empty routes can be deleted.`
    : confirmation.active
      ? `${route.name} will be available for active route assignments.`
      : `${route.name} will be marked inactive. Existing subscribers will remain linked to this route.`;

  return (
    <div
      aria-labelledby="route-confirmation-title"
      aria-modal="true"
      className="fixed inset-0 z-50 grid place-items-center bg-[#15251d]/35 px-4"
      role="dialog"
    >
      <div className="w-full max-w-md rounded border border-[#dce4de] bg-white p-5 shadow-xl">
        <h2 className="text-lg font-semibold text-[#15251d]" id="route-confirmation-title">
          {title}
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#637168]">{description}</p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            className="h-10 rounded border border-[#dce4de] px-4 text-sm font-semibold text-[#52655b]"
            disabled={pending}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className={`h-10 rounded px-4 text-sm font-semibold text-white disabled:opacity-60 ${deleting ? "bg-[#9a4b38]" : "bg-[#126d47]"}`}
            disabled={pending}
            onClick={onConfirm}
            type="button"
          >
            {pending ? "Saving..." : deleting ? "Delete route" : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

function FieldError({ id, messages }: { id: string; messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <p className="mt-1 text-xs text-[#8d4633]" id={id}>
      {messages.join(" ")}
    </p>
  );
}

function RouteStatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex rounded px-2 py-1 text-xs font-bold ${active ? "bg-[#e7f2eb] text-[#126d47]" : "bg-[#f1ece8] text-[#76645a]"}`}>
      {active ? "Active" : "Inactive"}
    </span>
  );
}
