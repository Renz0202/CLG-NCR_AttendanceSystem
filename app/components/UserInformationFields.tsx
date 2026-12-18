"use client";

import type { Dispatch, SetStateAction } from "react";
import { useId } from "react";

export type UserInformationRole = "Superadmin" | "Ushering Head" | "Ushering Assistant Head" | "Usherette" | "Church Member";
export type UserInformationDepartment = "Adult" | "Youth" | "Young Professional" | "Kids";
export type UserInformationAdultGroup = "Mens" | "Womens" | "";
export type UserInformationCellGroupRole = "Cellgroup Leader" | "Cellgroup Member" | "N/A";

export type UserInformationDraft = {
  role: UserInformationRole;
  lastName: string;
  firstName: string;
  middleInitial: string;
  email: string;
  contactNumber: string;
  isFirstTimer: boolean;
  invitedBy: string;
  age: string;
  address: string;
  localArea: string;
  department: UserInformationDepartment | "";
  adultGroup: UserInformationAdultGroup;
  cellGroup: string;
  cellGroupRole: UserInformationCellGroupRole | "";
  ministry: string;
};

type LeaderOption = { id: string; name: string; cellGroup?: string };

type Props = {
  value: UserInformationDraft;
  onChange: Dispatch<SetStateAction<UserInformationDraft>>;
  roleOptions: UserInformationRole[];
  roleDisabled?: boolean;
  leaders: LeaderOption[];
  inviterOptions: LeaderOption[];
  ministryOptions: string[];
  customMinistry: boolean;
  onCustomMinistryChange: (custom: boolean) => void;
};

const departmentOptions: UserInformationDepartment[] = ["Adult", "Youth", "Young Professional", "Kids"];
const adultGroupOptions: Exclude<UserInformationAdultGroup, "">[] = ["Mens", "Womens"];
const cellGroupRoleOptions: UserInformationCellGroupRole[] = ["Cellgroup Leader", "Cellgroup Member", "N/A"];
const usheringMinistry = "Ushering Ministry";
const isUsheringRole = (role: UserInformationRole) => role === "Ushering Head" || role === "Ushering Assistant Head" || role === "Usherette";
const optional = <span className="optional-label">(optional)</span>;

export default function UserInformationFields({
  value,
  onChange,
  roleOptions,
  roleDisabled = false,
  leaders,
  inviterOptions,
  ministryOptions,
  customMinistry,
  onCustomMinistryChange
}: Props) {
  const uniqueLeaders = Array.from(new Map(
    leaders.filter((leader) => leader.name.trim()).map((leader) => [leader.name.trim().toLowerCase(), leader])
  ).values());
  const uniqueInviters = Array.from(new Map(
    inviterOptions.filter((inviter) => inviter.name.trim()).map((inviter) => [inviter.name.trim().toLowerCase(), inviter])
  ).values());
  const inviterListId = useId();

  function setField<K extends keyof UserInformationDraft>(field: K, fieldValue: UserInformationDraft[K]) {
    onChange((current) => ({ ...current, [field]: fieldValue }));
  }

  return (
    <div className="personal-info-grid">
      <label>Role
        <select required value={value.role} disabled={roleDisabled} onChange={(event) => {
          const role = event.target.value as UserInformationRole;
          onCustomMinistryChange(false);
          onChange((current) => ({
            ...current,
            role,
            ministry: isUsheringRole(role) ? usheringMinistry : isUsheringRole(current.role) ? "" : current.ministry
          }));
        }}>
          {roleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
        </select>
      </label>
      <label>First name <span className="required-label">(required)</span>
        <input required value={value.firstName} onChange={(event) => setField("firstName", event.target.value)} autoComplete="given-name" />
      </label>
      <label>Last name <span className="required-label">(required)</span>
        <input required value={value.lastName} onChange={(event) => setField("lastName", event.target.value)} autoComplete="family-name" />
      </label>
      <label>Middle initial {optional}
        <input maxLength={2} value={value.middleInitial} onChange={(event) => setField("middleInitial", event.target.value.replace(/[^a-zA-Z.]/g, "").slice(0, 2))} />
      </label>
      <label>Email {value.role === "Church Member" ? optional : <span className="required-label">(required for login)</span>}
        <input type="email" required={value.role !== "Church Member"} value={value.email} onChange={(event) => setField("email", event.target.value)} autoComplete="email" />
      </label>
      <label>Contact Number {optional}
        <input type="tel" maxLength={32} value={value.contactNumber} onChange={(event) => setField("contactNumber", event.target.value)} autoComplete="tel" placeholder="e.g. 09xx xxx xxxx" />
      </label>
      <label className="personal-info-checkbox">
        <input type="checkbox" checked={value.isFirstTimer} onChange={(event) => onChange((current) => ({ ...current, isFirstTimer: event.target.checked, invitedBy: event.target.checked ? current.invitedBy : "" }))} />
        <span>First Timer Attendee</span>
      </label>
      {value.isFirstTimer && <label>Invited By <span className="required-label">(required)</span>
        <input required list={inviterListId} maxLength={120} value={value.invitedBy} onChange={(event) => setField("invitedBy", event.target.value)} placeholder="Name of the person who invited them" />
        <datalist id={inviterListId}>{uniqueInviters.map((inviter) => <option key={inviter.id} value={inviter.name} />)}</datalist>
      </label>}
      <label>Age {optional}
        <input type="number" min="1" max="120" value={value.age} onChange={(event) => setField("age", event.target.value)} />
      </label>
      <label className="personal-info-wide">Address {optional}
        <input value={value.address} onChange={(event) => setField("address", event.target.value)} autoComplete="street-address" />
      </label>
      <label>Local area <span className="required-label">(required)</span>
        <input required value={value.localArea} onChange={(event) => setField("localArea", event.target.value)} />
      </label>
      <label>Department {optional}
        <select value={value.department} onChange={(event) => {
          const department = event.target.value as UserInformationDepartment | "";
          onChange((current) => ({ ...current, department, adultGroup: department === "Adult" ? current.adultGroup : "" }));
        }}>
          <option value="">Select department</option>
          {departmentOptions.map((department) => <option key={department} value={department}>{department}</option>)}
        </select>
      </label>
      {value.department === "Adult" && <label>Adult group {optional}
        <select value={value.adultGroup} onChange={(event) => setField("adultGroup", event.target.value as UserInformationAdultGroup)}>
          <option value="">Select adult group</option>
          {adultGroupOptions.map((group) => <option key={group} value={group}>{group}</option>)}
        </select>
      </label>}
      <label>Cell group role {optional}
        <select value={value.cellGroupRole || "N/A"} onChange={(event) => {
          const cellGroupRole = event.target.value as UserInformationCellGroupRole;
          onChange((current) => ({
            ...current,
            cellGroupRole,
            cellGroup: cellGroupRole === current.cellGroupRole ? current.cellGroup : ""
          }));
        }}>
          {cellGroupRoleOptions.map((role) => <option key={role} value={role}>{role}</option>)}
        </select>
      </label>
      {value.cellGroupRole === "Cellgroup Member" && <label>Cell Leader Name {optional}
        <select value={uniqueLeaders.some((leader) => leader.name === value.cellGroup) ? value.cellGroup : ""} onChange={(event) => {
          if (event.target.value === "__no_group__") {
            onChange((current) => ({ ...current, cellGroupRole: "N/A", cellGroup: "" }));
            return;
          }
          onChange((current) => ({ ...current, cellGroupRole: "Cellgroup Member", cellGroup: event.target.value }));
        }}>
          <option value="">No leader assigned yet</option>
          {uniqueLeaders.map((leader) => <option key={leader.id} value={leader.name}>{leader.name}</option>)}
          <option value="__no_group__">N/A — no cell group</option>
        </select>
        {uniqueLeaders.length === 0 && <span className="user-role-help">No Cellgroup Leader is registered yet. Save this member now and assign a leader later.</span>}
      </label>}
      {isUsheringRole(value.role) ? <label>Ministry
        <input value={usheringMinistry} readOnly />
      </label> : <label>Ministry {optional}
        <select value={customMinistry ? "__other__" : value.ministry} onChange={(event) => {
          const selected = event.target.value;
          onCustomMinistryChange(selected === "__other__");
          setField("ministry", selected === "__other__" ? "" : selected);
        }}>
          <option value="">Select ministry</option>
          {ministryOptions.map((ministry) => <option key={ministry} value={ministry}>{ministry}</option>)}
          <option value="__other__">Other</option>
        </select>
      </label>}
      {customMinistry && !isUsheringRole(value.role) && <label>Enter ministry {optional}
        <input value={value.ministry} onChange={(event) => setField("ministry", event.target.value)} />
      </label>}
    </div>
  );
}
