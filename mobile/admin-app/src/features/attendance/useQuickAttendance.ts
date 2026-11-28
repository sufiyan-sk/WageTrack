import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";

import { mockAttendanceService } from "./mockAttendanceService";
import type { AttendanceStatus, MarkSingleAttendanceInput, UndoAttendanceInput } from "./types";

export interface UndoBannerState {
    id: string;
    message: string;
    detail: string;
    tone: "success" | "error";
    undoPayload?: UndoAttendanceInput;
}

export function useQuickAttendance(params: { dateKey: string; branch: string; shift: string }) {
    const queryClient = useQueryClient();
    const queryKey = ["attendance", "quick-roster", params.dateKey, params.branch, params.shift];

    // Prevent duplicate concurrent API requests per employee
    const inFlightRef = useRef<Set<string>>(new Set());
    const [inFlightEmployeeIds, setInFlightEmployeeIds] = useState<string[]>([]);
    const [banner, setBanner] = useState<UndoBannerState | null>(null);

    const rosterQuery = useQuery({
        queryKey,
        queryFn: () => mockAttendanceService.fetchRoster(params),
    });

    const markSingleMutation = useMutation({
        mutationFn: async (input: MarkSingleAttendanceInput) => {
            if (inFlightRef.current.has(input.employeeId)) {
                throw new Error("DUPLICATE_IN_FLIGHT");
            }
            inFlightRef.current.add(input.employeeId);
            setInFlightEmployeeIds(Array.from(inFlightRef.current));
            try {
                return await mockAttendanceService.markSingleAttendance(input, {
                    branch: params.branch,
                    shift: params.shift,
                });
            } finally {
                inFlightRef.current.delete(input.employeeId);
                setInFlightEmployeeIds(Array.from(inFlightRef.current));
            }
        },
        onSuccess: async (result) => {
            await queryClient.invalidateQueries({ queryKey: ["attendance", "quick-roster"] });
            setBanner({
                id: `banner-${Date.now()}`,
                tone: "success",
                message: `Marked ${result.record.employeeName} as ${formatStatusLabel(result.record.status)}`,
                detail: `Confirmed at ${result.confirmedAt} · By ${result.adminName}`,
                undoPayload: {
                    dateKey: params.dateKey,
                    kind: "single",
                    snapshotRecords: [
                        {
                            employeeId: result.record.id,
                            previousStatus: result.previousStatus,
                            previousCheckInTime: result.previousCheckInTime,
                            previousWorkedHoursLabel: result.previousWorkedHoursLabel,
                            previousSource: result.previousSource,
                            previousMarkedByAdmin: result.previousMarkedByAdmin,
                            previousMarkedAt: result.previousMarkedAt,
                        },
                    ],
                },
            });
        },
        onError: (err: Error) => {
            if (err.message === "DUPLICATE_IN_FLIGHT") return;
            setBanner({
                id: `err-${Date.now()}`,
                tone: "error",
                message: "Could not mark attendance",
                detail: err.message || "Server confirmation failed. Please retry.",
            });
        },
    });

    const bulkMarkMutation = useMutation({
        mutationFn: async () => {
            const currentRecords = rosterQuery.data?.records ?? [];
            const unmarkedSnapshots = currentRecords
                .filter((r) => r.status === "UNMARKED")
                .map((r) => ({
                    employeeId: r.id,
                    previousStatus: r.status,
                    previousCheckInTime: r.checkInTime,
                    previousWorkedHoursLabel: r.workedHoursLabel,
                    previousSource: r.source,
                    previousMarkedByAdmin: r.markedByAdmin,
                    previousMarkedAt: r.markedAt,
                }));

            const res = await mockAttendanceService.bulkMarkAllUnmarkedPresent(params);
            return { res, unmarkedSnapshots };
        },
        onSuccess: async ({ res, unmarkedSnapshots }) => {
            await queryClient.invalidateQueries({ queryKey: ["attendance", "quick-roster"] });
            if (res.affectedCount === 0) {
                setBanner({
                    id: `bulk-none-${Date.now()}`,
                    tone: "success",
                    message: "No unmarked employees eligible",
                    detail: "Existing attendance records were preserved.",
                });
                return;
            }
            setBanner({
                id: `bulk-${Date.now()}`,
                tone: "success",
                message: `Marked ${res.affectedCount} unmarked ${res.affectedCount === 1 ? "employee" : "employees"} Present`,
                detail: `${res.skippedCount} existing records preserved · Confirmed at ${res.confirmedAt}`,
                undoPayload: {
                    dateKey: params.dateKey,
                    kind: "bulk",
                    snapshotRecords: unmarkedSnapshots.filter((s) =>
                        res.affectedEmployeeIds.includes(s.employeeId),
                    ),
                },
            });
        },
        onError: (err: Error) => {
            setBanner({
                id: `bulk-err-${Date.now()}`,
                tone: "error",
                message: "Bulk attendance failed",
                detail: err.message || "Please try again.",
            });
        },
    });

    const undoMutation = useMutation({
        mutationFn: (payload: UndoAttendanceInput) =>
            mockAttendanceService.undoAttendanceAction(payload, {
                branch: params.branch,
                shift: params.shift,
            }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ["attendance", "quick-roster"] });
            setBanner({
                id: `undone-${Date.now()}`,
                tone: "success",
                message: "Attendance action undone",
                detail: "Previous attendance status restored.",
            });
        },
        onError: (err: Error) => {
            setBanner({
                id: `undo-err-${Date.now()}`,
                tone: "error",
                message: "Undo failed",
                detail: err.message || "Could not restore previous state.",
            });
        },
    });

    const dismissBanner = useCallback(() => setBanner(null), []);

    return {
        rosterQuery,
        markSingleMutation,
        bulkMarkMutation,
        undoMutation,
        inFlightEmployeeIds,
        banner,
        dismissBanner,
    };
}

function formatStatusLabel(status: AttendanceStatus): string {
    switch (status) {
        case "PRESENT":
            return "Present";
        case "HALF_DAY":
            return "Half Day";
        case "ABSENT":
            return "Absent";
        case "LEAVE":
            return "Leave";
        default:
            return "Unmarked";
    }
}
