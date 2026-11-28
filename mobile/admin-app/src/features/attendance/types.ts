export type AttendanceStatus = "UNMARKED" | "PRESENT" | "HALF_DAY" | "ABSENT" | "LEAVE";

export type AttendanceSource = "MANUAL" | "GPS" | "BIOMETRIC";

export type AttendanceFilterTab = "ALL" | AttendanceStatus;

export interface AttendanceCorrectionEntry {
    id: string;
    previousStatus: AttendanceStatus;
    newStatus: AttendanceStatus;
    changedBy: string;
    changedAt: string;
    reason: string;
}

export interface AttendanceGpsLocation {
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    distanceFromBranchMeters: number;
    addressLabel: string;
}

export interface QuickAttendanceEmployee {
    id: string;
    employeeCode: string;
    employeeName: string;
    avatarUri?: string;
    branchId: string;
    branchName: string;
    shiftName: string;
    dateKey: string;
    status: AttendanceStatus;
    checkInTime: string | null;
    checkOutTime: string | null;
    workedHoursLabel: string;
    source: AttendanceSource | null;
    location: AttendanceGpsLocation | null;
    markedByAdmin: string | null;
    markedAt: string | null;
    correctionHistory: AttendanceCorrectionEntry[];
}

export interface AttendanceSummaryCounts {
    present: number;
    halfDay: number;
    absent: number;
    unmarked: number;
    leave: number;
    total: number;
}

export interface AttendanceRosterResponse {
    dateKey: string;
    dateLabel: string;
    summary: AttendanceSummaryCounts;
    records: QuickAttendanceEmployee[];
}

export interface MarkSingleAttendanceInput {
    dateKey: string;
    employeeId: string;
    status: AttendanceStatus;
    reason?: string;
}

export interface MarkSingleAttendanceResult {
    record: QuickAttendanceEmployee;
    previousStatus: AttendanceStatus;
    previousCheckInTime: string | null;
    previousWorkedHoursLabel: string;
    previousSource: AttendanceSource | null;
    previousMarkedByAdmin: string | null;
    previousMarkedAt: string | null;
    summary: AttendanceSummaryCounts;
    confirmedAt: string;
    adminName: string;
}

export interface BulkMarkUnmarkedResult {
    affectedEmployeeIds: string[];
    affectedCount: number;
    skippedCount: number;
    summary: AttendanceSummaryCounts;
    confirmedAt: string;
    adminName: string;
}

export interface UndoAttendanceInput {
    dateKey: string;
    kind: "single" | "bulk";
    snapshotRecords: {
        employeeId: string;
        previousStatus: AttendanceStatus;
        previousCheckInTime: string | null;
        previousWorkedHoursLabel: string;
        previousSource: AttendanceSource | null;
        previousMarkedByAdmin: string | null;
        previousMarkedAt: string | null;
    }[];
}
