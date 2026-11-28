/**
 * DEVELOPMENT-ONLY SAMPLE DATA
 * Used exclusively in Stage 3 static UI preview screens.
 * Never treat this as production data; API integration begins in later stages.
 */

import type { BadgeTone } from "@/components";

export interface SampleEmployee {
    id: string;
    code: string;
    name: string;
    role: string;
    phone: string;
    branches: string[];
    wageType: "Daily" | "Hourly" | "Monthly";
    rateLabel: string;
    earnedTotal: string;
    paidTotal: string;
    outstandingLabel: string;
    outstandingAmount: string;
    advanceCredit: string;
    statusLabel: string;
    statusTone: BadgeTone;
    avatarStatusColor: string;
    attendanceRate: string;
}

export interface SampleAttendance {
    id: string;
    employeeName: string;
    branchName: string;
    statusLabel: string;
    statusTone: BadgeTone;
    checkInTime: string;
    checkOutTime: string;
    workedDuration: string;
    locationLabel: string;
}

export interface SampleWageEntry {
    id: string;
    title: string;
    dateLabel: string;
    rateDetail: string;
    branchName: string;
    amountLabel: string;
    direction: "credit" | "debit";
    settlementLabel: string;
    settlementTone: BadgeTone;
}

export interface SamplePayment {
    id: string;
    title: string;
    employeeName: string;
    dateLabel: string;
    methodLabel: string;
    referenceLabel: string;
    amountLabel: string;
    status: "posted" | "reversed";
}

export const DEV_ADMIN = {
    name: "Aarav Mehta",
    company: "Apex Build & Logistics Pvt. Ltd.",
    dateLabel: "Saturday, November 28, 2026",
};

export const DEV_BRANCHES = ["All Branches", "Main Plant", "North Depot", "Site B"];

export const DEV_EMPLOYEES: SampleEmployee[] = [
    {
        id: "emp-1",
        code: "EMP-101",
        name: "Rajesh Kumar",
        role: "Senior Welder",
        phone: "+91 98201 44120",
        branches: ["Main Plant", "North Depot"],
        wageType: "Daily",
        rateLabel: "₹800/day",
        earnedTotal: "₹14,700",
        paidTotal: "₹7,500",
        outstandingLabel: "Due ₹7,200",
        outstandingAmount: "₹7,200",
        advanceCredit: "₹0",
        statusLabel: "Present · Main Plant",
        statusTone: "success",
        avatarStatusColor: "#32B879",
        attendanceRate: "95%",
    },
    {
        id: "emp-2",
        code: "EMP-102",
        name: "Priya Sharma",
        role: "Site Supervisor",
        phone: "+91 98114 22890",
        branches: ["Main Plant"],
        wageType: "Monthly",
        rateLabel: "₹28,000/mo",
        earnedTotal: "₹28,000",
        paidTotal: "₹20,000",
        outstandingLabel: "Due ₹8,000",
        outstandingAmount: "₹8,000",
        advanceCredit: "₹0",
        statusLabel: "Present · Main Plant",
        statusTone: "success",
        avatarStatusColor: "#32B879",
        attendanceRate: "98%",
    },
    {
        id: "emp-3",
        code: "EMP-103",
        name: "Vikram Patel",
        role: "Machine Operator",
        phone: "+91 97650 31004",
        branches: ["North Depot"],
        wageType: "Daily",
        rateLabel: "₹700/day",
        earnedTotal: "₹700",
        paidTotal: "₹400",
        outstandingLabel: "Due ₹300",
        outstandingAmount: "₹300",
        advanceCredit: "₹0",
        statusLabel: "Half Day · North Depot",
        statusTone: "warning",
        avatarStatusColor: "#F3B94D",
        attendanceRate: "88%",
    },
    {
        id: "emp-4",
        code: "EMP-104",
        name: "Sunita Verma",
        role: "Electrical Tech",
        phone: "+91 99205 66118",
        branches: ["Site B", "Main Plant"],
        wageType: "Hourly",
        rateLabel: "₹120/hr",
        earnedTotal: "₹9,600",
        paidTotal: "₹11,600",
        outstandingLabel: "Adv ₹2,000",
        outstandingAmount: "₹0",
        advanceCredit: "₹2,000",
        statusLabel: "Absent",
        statusTone: "danger",
        avatarStatusColor: "#E65C69",
        attendanceRate: "82%",
    },
];

export const DEV_ATTENDANCE_LIST: SampleAttendance[] = [
    {
        id: "att-1",
        employeeName: "Rajesh Kumar",
        branchName: "Main Plant",
        statusLabel: "Present",
        statusTone: "success",
        checkInTime: "08:56 AM",
        checkOutTime: "06:04 PM",
        workedDuration: "9h 08m",
        locationLabel: "19.0760° N, 72.8777° E · Verified (32m)",
    },
    {
        id: "att-2",
        employeeName: "Priya Sharma",
        branchName: "Main Plant",
        statusLabel: "Present",
        statusTone: "success",
        checkInTime: "09:02 AM",
        checkOutTime: "Active",
        workedDuration: "4h 18m",
        locationLabel: "19.0764° N, 72.8781° E · Verified (18m)",
    },
    {
        id: "att-3",
        employeeName: "Vikram Patel",
        branchName: "North Depot",
        statusLabel: "Half Day",
        statusTone: "warning",
        checkInTime: "09:10 AM",
        checkOutTime: "01:25 PM",
        workedDuration: "4h 15m",
        locationLabel: "19.1136° N, 72.8697° E · 140m away",
    },
    {
        id: "att-4",
        employeeName: "Sunita Verma",
        branchName: "Site B",
        statusLabel: "Absent",
        statusTone: "danger",
        checkInTime: "--:--",
        checkOutTime: "--:--",
        workedDuration: "0h 00m",
        locationLabel: "Marked by Admin · Reason logged",
    },
];

export const DEV_WAGE_HISTORY: SampleWageEntry[] = [
    {
        id: "w-1",
        title: "Daily Wage (Updated Rate)",
        dateLabel: "Nov 28, 2026",
        rateDetail: "₹800.00 × 1.00 day",
        branchName: "Main Plant",
        amountLabel: "+₹800.00",
        direction: "credit",
        settlementLabel: "Unpaid ₹800",
        settlementTone: "warning",
    },
    {
        id: "w-2",
        title: "Attendance Bonus",
        dateLabel: "Nov 25, 2026",
        rateDetail: "Monthly punctuality reward",
        branchName: "Main Plant",
        amountLabel: "+₹500.00",
        direction: "credit",
        settlementLabel: "Paid ₹500",
        settlementTone: "success",
    },
    {
        id: "w-3",
        title: "Daily Wage (Partial Paid)",
        dateLabel: "Nov 20, 2026",
        rateDetail: "₹700.00 × 1.00 day",
        branchName: "North Depot",
        amountLabel: "+₹700.00",
        direction: "credit",
        settlementLabel: "Paid ₹400 · Due ₹300",
        settlementTone: "primary",
    },
    {
        id: "w-4",
        title: "Attendance Correction Delta",
        dateLabel: "Nov 14, 2026",
        rateDetail: "Present → Half Day adjustment",
        branchName: "North Depot",
        amountLabel: "-₹350.00",
        direction: "debit",
        settlementLabel: "Adjusted",
        settlementTone: "info",
    },
];

export const DEV_PAYMENTS: SamplePayment[] = [
    {
        id: "pay-1",
        title: "Partial Wage Payment",
        employeeName: "Vikram Patel",
        dateLabel: "Nov 27, 2026",
        methodLabel: "UPI",
        referenceLabel: "UPI#449021",
        amountLabel: "₹400.00",
        status: "posted",
    },
    {
        id: "pay-2",
        title: "Salary Advance",
        employeeName: "Sunita Verma",
        dateLabel: "Nov 24, 2026",
        methodLabel: "Cash",
        referenceLabel: "Voucher #108",
        amountLabel: "₹2,000.00",
        status: "posted",
    },
    {
        id: "pay-3",
        title: "Duplicate Wage Payment",
        employeeName: "Rajesh Kumar",
        dateLabel: "Nov 21, 2026",
        methodLabel: "Bank Transfer",
        referenceLabel: "NEFT#8819",
        amountLabel: "₹1,500.00",
        status: "reversed",
    },
];

export const DEV_WAGE_RATE_TIMELINE = [
    {
        id: "wr-2",
        period: "Nov 16, 2026 – Present",
        rate: "₹800 / day",
        note: "Annual skill grade upgrade",
        isActive: true,
    },
    {
        id: "wr-1",
        period: "Apr 01, 2026 – Nov 15, 2026",
        rate: "₹700 / day",
        note: "Historical earnings preserved at ₹700",
        isActive: false,
    },
];

// 5x7 attendance dot matrix inspired by profile heatmap reference
export const DEV_ATTENDANCE_DOTS: (0 | 1 | 2)[][] = [
    [1, 1, 2, 1, 1, 0, 1, 1, 1, 1, 2, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 0, 1, 1, 2, 1, 1, 1, 1],
    [1, 2, 1, 1, 0, 1, 1, 1, 1, 1, 1, 2, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1],
    [2, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1],
];
