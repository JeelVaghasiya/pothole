import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';
import { updateUserRoleByAdmin } from '../services/dataService';

const ROLE_META = {
  driver: {
    label: 'Driver',
    badge: 'bg-accent-subtle text-accent-text border-accent-border',
  },
  gov_admin: {
    label: 'Government Admin',
    badge: 'bg-warning-subtle text-warning-text border-warning-border',
  },
  emergency_services: {
    label: 'Emergency Services',
    badge: 'bg-danger-subtle text-danger-text border-danger-border',
  },
};

export default function UserRolesPanel({ users = [], onUserUpdated, onRefresh, pushToast }) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [roleDrafts, setRoleDrafts] = useState({});
  const [stationDrafts, setStationDrafts] = useState({});
  const [savingKey, setSavingKey] = useState(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (
        q &&
        !`${u.full_name || ''} ${u.email || ''} ${u.phone || ''} ${u.station_name || ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [users, search, roleFilter]);

  const roleCounts = useMemo(() => {
    return users.reduce(
      (acc, u) => {
        if (u.role === 'gov_admin') acc.gov_admin += 1;
        else if (u.role === 'emergency_services') acc.emergency_services += 1;
        else acc.driver += 1;
        return acc;
      },
      { driver: 0, gov_admin: 0, emergency_services: 0 }
    );
  }, [users]);

  const handleSaveRole = async (user) => {
    const nextRole = roleDrafts[user.account_key] ?? user.role;
    const nextStation = (stationDrafts[user.account_key] ?? user.station_name ?? '').trim();
    setSavingKey(user.account_key);

    try {
      const updated = await updateUserRoleByAdmin(user.account_key, nextRole, {
        station_name: nextRole === 'emergency_services' ? nextStation : user.station_name || '',
      });
      onUserUpdated?.(updated);
      setRoleDrafts((prev) => {
        const next = { ...prev };
        delete next[user.account_key];
        return next;
      });
      pushToast?.({
        type: 'success',
        title: 'User Role Updated',
        message: `${updated.full_name || updated.email} is now ${ROLE_META[updated.role]?.label || updated.role}.`,
      });
    } catch (err) {
      pushToast?.({
        type: 'error',
        title: 'Role Update Failed',
        message: err?.message || 'Unable to update user role.',
      });
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <section
      aria-label="Registered user role management"
      className="glass-panel-strong space-y-5 rounded-3xl p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-4">
        <div className="flex items-center gap-2.5">
          <Users className="h-5 w-5 text-accent-text" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-text-primary">User Accounts &amp; Role Assignment</h2>
            <p className="text-xs text-text-secondary">
              Convert regular Driver accounts to Government Admin or Emergency Services.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-accent-border bg-accent-subtle px-2.5 py-1 font-semibold text-accent-text">
            {roleCounts.driver} Drivers
          </span>
          <span className="rounded-full border border-warning-border bg-warning-subtle px-2.5 py-1 font-semibold text-warning-text">
            {roleCounts.gov_admin} Gov Admins
          </span>
          <span className="rounded-full border border-danger-border bg-danger-subtle px-2.5 py-1 font-semibold text-danger-text">
            {roleCounts.emergency_services} Emergency
          </span>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="flex min-h-9 cursor-pointer items-center gap-1 rounded-xl border border-border-default bg-bg-surface px-2.5 font-semibold text-text-primary hover:bg-bg-sunken"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, phone, or station..."
            aria-label="Search registered users"
            className="min-h-11 w-full rounded-xl border border-border-default bg-bg-surface py-2 pr-3 pl-9 text-sm text-text-primary"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          aria-label="Filter users by role"
          className="min-h-11 rounded-xl border border-border-default bg-bg-surface px-3 text-sm font-medium text-text-primary"
        >
          <option value="all">All Roles ({users.length})</option>
          <option value="driver">Driver ({roleCounts.driver})</option>
          <option value="gov_admin">Government Admin ({roleCounts.gov_admin})</option>
          <option value="emergency_services">Emergency Services ({roleCounts.emergency_services})</option>
        </select>
      </div>

      <div className="space-y-3">
        {filteredUsers.length === 0 ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-sunken px-4 py-8 text-center text-sm text-text-muted">
            {users.length === 0
              ? 'No regular user accounts registered yet. Users appear here after creating an account on the home page.'
              : 'No user accounts match the current filter.'}
          </div>
        ) : (
          filteredUsers.map((u) => {
            const currentMeta = ROLE_META[u.role] || ROLE_META.driver;
            const draftRole = roleDrafts[u.account_key] ?? u.role;
            const draftStation = stationDrafts[u.account_key] ?? u.station_name ?? '';
            const roleChanged = draftRole !== u.role;
            const stationChanged =
              draftRole === 'emergency_services' && draftStation.trim() !== (u.station_name || '').trim();
            const isDirty = roleChanged || stationChanged;
            const isSaving = savingKey === u.account_key;

            return (
              <div
                key={u.account_key}
                data-user-email={u.email}
                className="flex flex-col gap-3 rounded-2xl border border-border-default bg-bg-surface p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-bold text-text-primary">
                      {u.full_name || 'Unnamed User'}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${currentMeta.badge}`}
                    >
                      {currentMeta.label}
                    </span>
                  </div>
                  <p className="truncate text-xs text-text-secondary">
                    <span className="font-mono">{u.email}</span>
                    {u.phone ? ` · ${u.phone}` : ''}
                    {u.vehicle_info ? ` · ${u.vehicle_info}` : ''}
                  </p>
                  {(u.service_type || (u.station_name && u.role === 'emergency_services')) && (
                    <p className="text-xs font-medium text-danger-text">
                      ESV Unit: {u.service_type || u.station_name}
                      {u.station_name && u.service_type && u.station_name !== u.service_type
                        ? ` (${u.station_name})`
                        : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <select
                    aria-label={`Assign role for ${u.email}`}
                    value={draftRole}
                    onChange={(e) =>
                      setRoleDrafts((prev) => ({ ...prev, [u.account_key]: e.target.value }))
                    }
                    className="min-h-10 rounded-xl border border-border-default bg-bg-sunken px-3 text-xs font-semibold text-text-primary"
                  >
                    <option value="driver">Driver</option>
                    <option value="gov_admin">Government Admin</option>
                    <option value="emergency_services">Emergency Services</option>
                  </select>

                  {draftRole === 'emergency_services' && (
                    <input
                      type="text"
                      aria-label={`Emergency station for ${u.email}`}
                      value={draftStation}
                      onChange={(e) =>
                        setStationDrafts((prev) => ({ ...prev, [u.account_key]: e.target.value }))
                      }
                      placeholder="Dispatch station (optional)"
                      className="min-h-10 rounded-xl border border-border-default bg-bg-surface px-3 text-xs text-text-primary sm:w-44"
                    />
                  )}

                  <button
                    type="button"
                    disabled={isSaving || !isDirty}
                    onClick={() => handleSaveRole(u)}
                    className={`flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
                      isDirty
                        ? 'cursor-pointer bg-accent-solid text-text-on-accent hover:bg-accent-solid-hover'
                        : 'cursor-not-allowed border border-border-default bg-bg-sunken text-text-muted'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {isSaving ? 'Saving...' : 'Save Role'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
