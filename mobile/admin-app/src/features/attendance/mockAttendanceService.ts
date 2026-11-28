/**
 * DEVELOPMENT-ONLY MOCK ATTENDANCE ADAPTER
 * Simulates async backend endpoints and server-confirmed summary calculations
 * until backend Stage 4/5 attendance APIs are connected.
 * Never ship mock fallbacks as production behavior.
 */

import type {
    AttendanceCorrectionEntry,
    AttendanceRosterResponse,
    AttendanceSummaryCounts,
    BulkMarkUnmarkedResult,
    MarkSingleAttendanceInput,
    MarkSingleAttendanceResult,
    QuickAttendanceEmployee,
    UndoAttendanceInput,
} from "./types";

export const DEV_ATTENDANCE_DATES = [
    { key: "2026-11-26", label: "Thu, Nov 26, 2026" },
    { key: "2026-11-27", label: "Fri, Nov 27, 2026" },
    { key: "2026-11-28", label: "Sat, Nov 28, 2026" },
] as const;

export const DEV_BRANCH_OPTIONS = ["All Branches", "Main Plant", "North Depot", "Site B"] as const;
export const DEV_SHIFT_OPTIONS = [
    "All Shifts",
    "Day Shift (09:00–18:00)",
    "Morning Shift (07:00–16:00)",
    "Night Shift (21:00–06:00)",
] as const;

const CURRENT_ADMIN_NAME = "Aarav Mehta (Admin)";

function formatCurrentTime(): string {
    const now = new Date();
    return now.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

function computeSummary(records: QuickAttendanceEmployee[]): AttendanceSummaryCounts {
    let present = 0;
    let halfDay = 0;
    let absent = 0;
    let unmarked = 0;
    let leave = 0;

    for (const r of records) {
        if (r.status === "PRESENT") present += 1;
        else if (r.status === "HALF_DAY") halfDay += 1;
        else if (r.status === "ABSENT") absent += 1;
        else if (r.status === "LEAVE") leave += 1;
        else unmarked += 1;
    }

    return {
        present,
        halfDay,
        absent,
        unmarked,
        leave,
        total: records.length,
    };
}

function buildSeedRecords(dateKey: string): QuickAttendanceEmployee[] {
    const isToday = dateKey === "2026-11-28";

    return [
        {
            id: "emp-101",
            employeeCode: "EMP-101",
            employeeName: "Rajesh Kumar",
            branchId: "br-main",
            branchName: "Main Plant",
            shiftName: "Day Shift (09:00–18:00)",
            dateKey,
            status: "PRESENT",
            checkInTime: "08:56 AM",
            checkOutTime: isToday ? null : "06:04 PM",
            workedHoursLabel: isToday ? "Active · 5h 12m" : "9h 08m",
            source: "GPS",
            location: {
                latitude: 19.07609,
                longitude: 72.877426,
                accuracyMeters: 12,
                distanceFromBranchMeters: 32,
                addressLabel: "Andheri East Industrial Estate, Mumbai",
            },
            markedByAdmin: "Self Check-In (GPS)",
            markedAt: `${dateKey} 08:56 AM`,
            correctionHistory: [],
        },
        {
            id: "emp-102",
            employeeCode: "EMP-102",
            employeeName: "Priya Sharma",
            branchId: "br-main",
            branchName: "Main Plant",
            shiftName: "Day Shift (09:00–18:00)",
            dateKey,
            status: isToday ? "UNMARKED" : "PRESENT",
            checkInTime: isToday ? null : "09:01 AM",
            checkOutTime: isToday ? null : "06:00 PM",
            workedHoursLabel: isToday ? "0h 00m" : "8h 59m",
            source: isToday ? null : "BIOMETRIC",
            location: isToday
                ? null
                : {
                      latitude: 19.0764,
                      longitude: 72.8781,
                      accuracyMeters: 15,
                      distanceFromBranchMeters: 18,
                      addressLabel: "Main Plant Gate 1, Mumbai",
                  },
            markedByAdmin: isToday ? null : "Biometric Terminal #2",
            markedAt: isToday ? null : `${dateKey} 09:01 AM`,
            correctionHistory: [],
        },
        {
            id: "emp-103",
            employeeCode: "EMP-103",
            employeeName: "Vikram Patel",
            branchId: "br-north",
            branchName: "North Depot",
            shiftName: "Morning Shift (07:00–16:00)",
            dateKey,
            status: "HALF_DAY",
            checkInTime: "09:10 AM",
            checkOutTime: "01:25 PM",
            workedHoursLabel: "4h 15m",
            source: "MANUAL",
            location: {
                latitude: 19.113645,
                longitude: 72.869734,
                accuracyMeters: 24,
                distanceFromBranchMeters: 140,
                addressLabel: "North Depot Yard B, Goregaon",
            },
            markedByAdmin: CURRENT_ADMIN_NAME,
            markedAt: `${dateKey} 01:35 PM`,
            correctionHistory: [
                {
                    id: "corr-1",
                    previousStatus: "PRESENT",
                    newStatus: "HALF_DAY",
                    changedBy: CURRENT_ADMIN_NAME,
                    changedAt: `${dateKey} 01:35 PM`,
                    reason: "Left early after morning loading shift",
                },
            ],
        },
        {
            id: "emp-104",
            employeeCode: "EMP-104",
            employeeName: "Sunita Verma",
            branchId: "br-siteb",
            branchName: "Site B",
            shiftName: "Day Shift (09:00–18:00)",
            dateKey,
            status: isToday ? "UNMARKED" : "ABSENT",
            checkInTime: null,
            checkOutTime: null,
            workedHoursLabel: "0h 00m",
            source: isToday ? null : "MANUAL",
            location: null,
            markedByAdmin: isToday ? null : CURRENT_ADMIN_NAME,
            markedAt: isToday ? null : `${dateKey} 10:15 AM`,
            correctionHistory: [],
        },
        {
            id: "emp-105",
            employeeCode: "EMP-105",
            employeeName: "Arjun Nair",
            branchId: "br-north",
            branchName: "North Depot",
            shiftName: "Morning Shift (07:00–16:00)",
            dateKey,
            status: isToday ? "UNMARKED" : "PRESENT",
            checkInTime: isToday ? null : "07:04 AM",
            checkOutTime: isToday ? null : "04:05 PM",
            workedHoursLabel: isToday ? "0h 00m" : "9h 01m",
            source: isToday ? null : "GPS",
            location: isToday
                ? null
                : {
                      latitude: 19.1141,
                      longitude: 72.8702,
                      accuracyMeters: 18,
                      distanceFromBranchMeters: 45,
                      addressLabel: "North Depot Loading Bay",
                  },
            markedByAdmin: isToday ? null : "Self Check-In (GPS)",
            markedAt: isToday ? null : `${dateKey} 07:04 AM`,
            correctionHistory: [],
        },
        {
            id: "emp-106",
            employeeCode: "EMP-106",
            employeeName: "Meera Joshi",
            branchId: "br-main",
            branchName: "Main Plant",
            shiftName: "Day Shift (09:00–18:00)",
            dateKey,
            status: "LEAVE",
            checkInTime: null,
            checkOutTime: null,
            workedHoursLabel: "Paid Leave",
            source: "MANUAL",
            location: null,
            markedByAdmin: CURRENT_ADMIN_NAME,
            markedAt: `${dateKey} 08:30 AM`,
            correctionHistory: [],
        },
        {
            id: "emp-107",
            employeeCode: "EMP-107",
            employeeName: "Karthik Rao",
            branchId: "br-siteb",
            branchName: "Site B",
            shiftName: "Night Shift (21:00–06:00)",
            dateKey,
            status: isToday ? "UNMARKED" : "PRESENT",
            checkInTime: isToday ? null : "09:00 PM",
            checkOutTime: isToday ? null : "06:02 AM",
            workedHoursLabel: isToday ? "0h 00m" : "9h 02m",
            source: isToday ? null : "BIOMETRIC",
            location: {
                latitude: 19.0488,
                longitude: 72.9122,
                accuracyMeters: 10,
                distanceFromBranchMeters: 15,
                addressLabel: "Site B Substation Gate, Chembur",
            },
            markedByAdmin: isToday ? null : "Biometric Terminal #4",
            markedAt: isToday ? null : `${dateKey} 09:00 PM`,
            correctionHistory: [],
        },
        {
            id: "emp-108",
            employeeCode: "EMP-108",
            employeeName: "Deepak Yadav",
            branchId: "br-main",
            branchName: "Main Plant",
            shiftName: "Day Shift (09:00–18:00)",
            dateKey,
            status: "ABSENT",
            checkInTime: null,
            checkOutTime: null,
            workedHoursLabel: "0h 00m",
            source: "MANUAL",
            location: null,
            markedByAdmin: CURRENT_ADMIN_NAME,
            markedAt: `${dateKey} 10:05 AM`,
            correctionHistory: [],
        },
        {
            id: "emp-109",
            employeeCode: "EMP-109",
            employeeName: "Farhan Shaikh",
            branchId: "br-north",
            branchName: "North Depot",
            shiftName: "Day Shift (09:00–18:00)",
            dateKey,
            status: isToday ? "UNMARKED" : "PRESENT",
            checkInTime: isToday ? null : "08:58 AM",
            checkOutTime: isToday ? null : "06:00 PM",
            workedHoursLabel: isToday ? "0h 00m" : "9h 02m",
            source: isToday ? null : "GPS",
            location: isToday
                ? null
                : {
                      latitude: 19.1132,
                      longitude: 72.8691,
                      accuracyMeters: 19,
                      distanceFromBranchMeters: 52,
                      addressLabel: "North Depot Gate 2, Goregaon",
                  },
            markedByAdmin: isToday ? null : "Self Check-In (GPS)",
            markedAt: isToday ? null : `${dateKey} 08:58 AM`,
            correctionHistory: [],
        },
    ];
}

// In-memory store keyed by dateKey so navigating away & back preserves state during dev preview
const storeByDate = new Map<string, QuickAttendanceEmployee[]>();

function getOrSeedRecords(dateKey: string): QuickAttendanceEmployee[] {
    let list = storeByDate.get(dateKey);
    if (!list) {
        list = buildSeedRecords(dateKey);
        storeByDate.set(dateKey, list);
    }
    return list;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockAttendanceService = {
    async fetchRoster(params: {
        dateKey: string;
        branch: string;
        shift: string;
    }): Promise<AttendanceRosterResponse> {
        await delay(260);
        const allForDate = getOrSeedRecords(params.dateKey);
        const scoped = allForDate.filter((item) => {
            const branchOk = params.branch === "All Branches" || item.branchName === params.branch;
            const shiftOk = params.shift === "All Shifts" || item.shiftName === params.shift;
            return branchOk && shiftOk;
        });

        const dateMeta =
            DEV_ATTENDANCE_DATES.find((d) => d.key === params.dateKey) ?? DEV_ATTENDANCE_DATES[2];

        return {
            dateKey: params.dateKey,
            dateLabel: dateMeta.label,
            summary: computeSummary(scoped),
            records: scoped.map((r) => ({ ...r, correctionHistory: [...r.correctionHistory] })),
        };
    },

    async markSingleAttendance(
        input: MarkSingleAttendanceInput,
        scope: { branch: string; shift: string },
    ): Promise<MarkSingleAttendanceResult> {
        await delay(320);
        const list = getOrSeedRecords(input.dateKey);
        const idx = list.findIndex((item) => item.id === input.employeeId);
        if (idx === -1) {
            throw new Error("Employee record not found for selected date.");
        }

        const existing = list[idx]!;
        const nowTime = formatCurrentTime();
        const timestampLabel = `${input.dateKey} ${nowTime}`;

        const snapshot = {
            previousStatus: existing.status,
            previousCheckInTime: existing.checkInTime,
            previousWorkedHoursLabel: existing.workedHoursLabel,
            previousSource: existing.source,
            previousMarkedByAdmin: existing.markedByAdmin,
            previousMarkedAt: existing.markedAt,
        };

        const correctionEntry: AttendanceCorrectionEntry[] =
            existing.status !== "UNMARKED" && existing.status !== input.status
                ? [
                      {
                          id: `corr-${Date.now()}`,
                          previousStatus: existing.status,
                          newStatus: input.status,
                          changedBy: CURRENT_ADMIN_NAME,
                          changedAt: timestampLabel,
                          reason: input.reason?.trim() || "Updated by Admin in Quick Attendance",
                      },
                      ...existing.correctionHistory,
                  ]
                : existing.correctionHistory;

        const nextCheckIn =
            input.status === "PRESENT" || input.status === "HALF_DAY"
                ? (existing.checkInTime ?? nowTime)
                : null;

        const nextWorked =
            input.status === "PRESENT"
                ? "Marked · Full Day"
                : input.status === "HALF_DAY"
                  ? "Marked · Half Day"
                  : input.status === "LEAVE"
                    ? "Paid Leave"
                    : "0h 00m";

        const updated: QuickAttendanceEmployee = {
            ...existing,
            status: input.status,
            checkInTime: nextCheckIn,
            workedHoursLabel: nextWorked,
            source: existing.source ?? "MANUAL",
            markedByAdmin: CURRENT_ADMIN_NAME,
            markedAt: timestampLabel,
            correctionHistory: correctionEntry,
        };

        list[idx] = updated;

        const scoped = list.filter((item) => {
            const branchOk = scope.branch === "All Branches" || item.branchName === scope.branch;
            const shiftOk = scope.shift === "All Shifts" || item.shiftName === scope.shift;
            return branchOk && shiftOk;
        });

        return {
            record: updated,
            ...snapshot,
            summary: computeSummary(scoped),
            confirmedAt: nowTime,
            adminName: CURRENT_ADMIN_NAME,
        };
    },

    async bulkMarkAllUnmarkedPresent(params: {
        dateKey: string;
        branch: string;
        shift: string;
    }): Promise<BulkMarkUnmarkedResult> {
        await delay(420);
        const list = getOrSeedRecords(params.dateKey);
        const nowTime = formatCurrentTime();
        const timestampLabel = `${params.dateKey} ${nowTime}`;

        const affectedEmployeeIds: string[] = [];
        let skippedCount = 0;

        for (let i = 0; i < list.length; i += 1) {
            const item = list[i]!;
            const inScope =
                (params.branch === "All Branches" || item.branchName === params.branch) &&
                (params.shift === "All Shifts" || item.shiftName === params.shift);

            if (!inScope) continue;

            // Business rule: ONLY eligible unmarked employees are affected; existing records are NEVER overwritten
            if (item.status === "UNMARKED") {
                affectedEmployeeIds.push(item.id);
                list[i] = {
                    ...item,
                    status: "PRESENT",
                    checkInTime: nowTime,
                    workedHoursLabel: "Marked · Full Day",
                    source: "MANUAL",
                    markedByAdmin: CURRENT_ADMIN_NAME,
                    markedAt: timestampLabel,
                };
            } else {
                skippedCount += 1;
            }
        }

        const scoped = list.filter((item) => {
            const branchOk = params.branch === "All Branches" || item.branchName === params.branch;
            const shiftOk = params.shift === "All Shifts" || item.shiftName === params.shift;
            return branchOk && shiftOk;
        });

        return {
            affectedEmployeeIds,
            affectedCount: affectedEmployeeIds.length,
            skippedCount,
            summary: computeSummary(scoped),
            confirmedAt: nowTime,
            adminName: CURRENT_ADMIN_NAME,
        };
    },

    async undoAttendanceAction(
        input: UndoAttendanceInput,
        scope: { branch: string; shift: string },
    ): Promise<AttendanceSummaryCounts> {
        await delay(260);
        const list = getOrSeedRecords(input.dateKey);

        for (const snap of input.snapshotRecords) {
            const idx = list.findIndex((item) => item.id === snap.employeeId);
            if (idx === -1) continue;
            const current = list[idx]!;
            list[idx] = {
                ...current,
                status: snap.previousStatus,
                checkInTime: snap.previousCheckInTime,
                workedHoursLabel: snap.previousWorkedHoursLabel,
                source: snap.previousSource,
                markedByAdmin: snap.previousMarkedByAdmin,
                markedAt: snap.previousMarkedAt,
            };
        }

        const scoped = list.filter((item) => {
            const branchOk = scope.branch === "All Branches" || item.branchName === scope.branch;
            const shiftOk = scope.shift === "All Shifts" || item.shiftName === scope.shift;
            return branchOk && shiftOk;
        });

        return computeSummary(scoped);
    },
};
