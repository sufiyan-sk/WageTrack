import { useMemo } from "react";

import type { EmployeeListItemData } from "@/features/employees/types";

import { DropdownSelector, type DropdownOption } from "./DropdownSelector";

export interface EmployeeSelectorProps {
    label?: string | undefined;
    employees: EmployeeListItemData[];
    selectedEmployeeId: string;
    onSelect: (employee: EmployeeListItemData) => void;
    placeholder?: string | undefined;
    loading?: boolean | undefined;
    showCardShadow?: boolean | undefined;
}

export function EmployeeSelector({
    label,
    employees,
    selectedEmployeeId,
    onSelect,
    placeholder = "Type employee name or code...",
    loading = false,
    showCardShadow = false,
}: EmployeeSelectorProps) {
    const options = useMemo<DropdownOption<string>[]>(
        () =>
            employees.map((emp) => ({
                value: emp.id,
                label: emp.full_name,
                subtitle: `${emp.employee_code} · ${emp.primary_branch.name}${emp.designation ? ` · ${emp.designation}` : ""}`,
                avatarName: emp.full_name,
                ...(emp.profile_photo_url ? { avatarUri: emp.profile_photo_url } : {}),
                searchText: `${emp.employee_code} ${emp.primary_branch.name} ${emp.designation}`,
            })),
        [employees],
    );

    return (
        <DropdownSelector
            label={label}
            options={options}
            value={selectedEmployeeId}
            onSelect={(opt) => {
                const match = employees.find((emp) => emp.id === opt.value);
                if (match) {
                    onSelect(match);
                }
            }}
            searchable
            placeholder={placeholder}
            emptyTitle="No matching employees"
            emptySubtitle="Try another name or employee code"
            loading={loading}
            showCardShadow={showCardShadow}
        />
    );
}
