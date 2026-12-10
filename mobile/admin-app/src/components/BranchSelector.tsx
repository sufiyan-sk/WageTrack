import { useMemo } from "react";

import type { BranchItem } from "@/features/company/types";

import { DropdownSelector, type DropdownOption } from "./DropdownSelector";

export interface BranchSelectorProps {
    branches: BranchItem[];
    selectedBranchId: string;
    onSelect: (branchId: string) => void;
    label?: string | undefined;
    placeholder?: string | undefined;
    includeAllOption?: boolean | undefined;
    allOptionLabel?: string | undefined;
    compactDisplayLabel?: string | undefined;
    variant?: "field" | "compact" | undefined;
    showCardShadow?: boolean | undefined;
    menuAlign?: "left" | "right" | undefined;
    menuMinWidth?: number | undefined;
    loading?: boolean | undefined;
    disabled?: boolean | undefined;
    error?: string | undefined;
    open?: boolean | undefined;
    onOpenChange?: ((open: boolean) => void) | undefined;
}

export function BranchSelector({
    branches,
    selectedBranchId,
    onSelect,
    label,
    placeholder = "Select branch...",
    includeAllOption = false,
    allOptionLabel = "All Branches",
    compactDisplayLabel,
    variant = "field",
    showCardShadow = false,
    menuAlign = "left",
    menuMinWidth,
    loading = false,
    disabled = false,
    error,
    open,
    onOpenChange,
}: BranchSelectorProps) {
    const options = useMemo<DropdownOption<string>[]>(() => {
        const mapped: DropdownOption<string>[] = branches.map((branch) => {
            const location = [branch.city, branch.state].filter(Boolean).join(", ");
            const subtitleParts = [branch.code, location].filter(Boolean);
            return {
                value: branch.id,
                label: branch.name,
                subtitle: subtitleParts.length > 0 ? subtitleParts.join(" · ") : undefined,
                icon: "business-outline",
            };
        });

        if (includeAllOption) {
            return [
                {
                    value: "",
                    label: allOptionLabel,
                    subtitle: "Show employees across all branches",
                    icon: "layers-outline",
                },
                ...mapped,
            ];
        }

        return mapped;
    }, [branches, includeAllOption, allOptionLabel]);

    return (
        <DropdownSelector
            label={label}
            options={options}
            value={selectedBranchId}
            onSelect={(opt) => onSelect(opt.value)}
            searchable={false}
            placeholder={placeholder}
            compactDisplayLabel={compactDisplayLabel}
            emptyTitle="No branches available"
            emptySubtitle="Add a branch in company settings"
            icon="business-outline"
            variant={variant}
            showCardShadow={showCardShadow}
            menuAlign={menuAlign}
            menuMinWidth={menuMinWidth}
            loading={loading}
            disabled={disabled}
            error={error}
            open={open}
            onOpenChange={onOpenChange}
        />
    );
}
