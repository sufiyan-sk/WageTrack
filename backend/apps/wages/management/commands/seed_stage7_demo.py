from __future__ import annotations

from datetime import date, time, timedelta
from decimal import Decimal
from typing import Any

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.accounts.models import (
    AccountStatusChoices,
    CompanyMembership,
    MembershipStatusChoices,
    RoleChoices,
)
from apps.attendance.models import AttendanceStatusChoices
from apps.attendance.services import local_today_for_company, mark_manual_attendance
from apps.companies.models import (
    AttendancePolicy,
    Branch,
    BranchStatusChoices,
    Company,
    CompanySettings,
    PaymentScheduleChoices,
)
from apps.employees.services import create_employee
from apps.payroll.models import (
    PaymentMethodChoices,
    TransactionTypeChoices,
)
from apps.payroll.services import (
    create_financial_transaction,
    create_salary_payment,
    finalize_payroll,
    preview_payroll,
)
from apps.wages.models import (
    CompensationTypeChoices,
    HalfDayPolicyChoices,
    OvertimePolicyChoices,
    WorkingDayPolicyChoices,
)
from apps.wages.services import create_compensation_profile

User = get_user_model()


class Command(BaseCommand):
    help = (
        "Reset/seed a fresh Stage 7 demo DB with company, branches, staff, "
        "attendance, compensation & wage ledger data."
    )

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument(
            "--fresh",
            action="store_true",
            help="Flush existing database tables cleanly before seeding Stage 7 demo data.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        if options.get("fresh"):
            self.stdout.write("Flushing existing database tables...")
            call_command("flush", interactive=False, verbosity=0)
            cache.clear()

        with transaction.atomic():
            if Company.objects.filter(slug="apex-build-demo").exists():
                self.stdout.write(
                    self.style.WARNING(
                        "Demo company 'apex-build-demo' already exists. "
                        "Re-run with --fresh to rebuild cleanly."
                    )
                )
                return

            admin_user = User.objects.create_user(
                email="admin@wagetrack.demo",
                password="DemoPassword123!",
                first_name="Aarav",
                last_name="Admin",
                phone="+919820000001",
                role=RoleChoices.COMPANY_OWNER,
                account_status=AccountStatusChoices.ACTIVE,
                is_email_verified=True,
                is_staff=True,
            )

            company = Company.objects.create(
                name="Apex Build & Logistics Pvt. Ltd.",
                slug="apex-build-demo",
                industry="Construction & Logistics",
                phone="+917923240000",
                email="payroll@apexbuild.demo",
                address="Plot 42, GIDC Industrial Estate",
                country="India",
                state="Gujarat",
                city="Gandhinagar",
                postal_code="382028",
                timezone="Asia/Kolkata",
                currency_code="INR",
            )
            CompanySettings.objects.create(
                company=company,
                default_work_hours=Decimal("8.00"),
                default_payment_schedule=PaymentScheduleChoices.MONTHLY,
            )
            AttendancePolicy.objects.create(
                company=company,
                work_start_time=time(9, 0),
                work_end_time=time(18, 0),
                late_grace_minutes=15,
                half_day_threshold_minutes=240,
                overtime_enabled=True,
                allow_multiple_checkins=True,
            )
            CompanyMembership.objects.create(
                company=company,
                user=admin_user,
                role=RoleChoices.COMPANY_OWNER,
                status=MembershipStatusChoices.ACTIVE,
                is_active=True,
            )

            branch_gnd = Branch.objects.create(
                company=company,
                name="Gandhinagar Main Plant",
                code="GND-01",
                address="Plot 42, Sector 28 GIDC",
                city="Gandhinagar",
                state="Gujarat",
                postal_code="382028",
                status=BranchStatusChoices.ACTIVE,
                is_primary=True,
            )
            branch_srt = Branch.objects.create(
                company=company,
                name="Surat Logistics Hub",
                code="SRT-02",
                address="Gate 4, Hazira Road",
                city="Surat",
                state="Gujarat",
                postal_code="394270",
                status=BranchStatusChoices.ACTIVE,
                is_primary=False,
            )

            today = local_today_for_company(company)
            day_minus_1 = today - timedelta(days=1)
            day_minus_2 = today - timedelta(days=2)
            day_minus_3 = today - timedelta(days=3)
            day_minus_5 = today - timedelta(days=5)

            # Previous calendar month (guaranteed cleanly bounded for Monthly salary showcase)
            prev_month_end = today.replace(day=1) - timedelta(days=1)
            prev_month_start = prev_month_end.replace(day=1)
            prev_month_str = prev_month_start.strftime("%Y-%m")
            curr_month_start = today.replace(day=1)

            def make_emp(
                code: str,
                name: str,
                phone: str,
                branch: Branch,
                designation: str,
                department: str,
                schedule: str,
            ):
                return create_employee(
                    company=company,
                    actor=admin_user,
                    actor_role=RoleChoices.COMPANY_OWNER,
                    data={
                        "employee_code": code,
                        "full_name": name,
                        "phone": phone,
                        "email": f"{code.lower()}@apexbuild.demo",
                        "joining_date": date(2026, 1, 15),
                        "designation": designation,
                        "department": department,
                        "primary_branch_id": branch.id,
                        "assigned_branch_ids": [branch.id],
                        "payment_schedule": schedule,
                    },
                )

            emp_daily = make_emp(
                "EMP-001",
                "Aarav Mehta",
                "+919820010001",
                branch_gnd,
                "Senior Mason",
                "Civil Works",
                PaymentScheduleChoices.DAILY,
            )
            emp_hourly = make_emp(
                "EMP-002",
                "Karan Verma",
                "+919820010002",
                branch_gnd,
                "CNC Operator",
                "Machining",
                PaymentScheduleChoices.WEEKLY,
            )
            emp_monthly = make_emp(
                "EMP-003",
                "Meera Nair",
                "+919820010003",
                branch_srt,
                "Site Supervisor",
                "Operations",
                PaymentScheduleChoices.MONTHLY,
            )
            emp_adjust = make_emp(
                "EMP-004",
                "Rohan Deshmukh",
                "+919820010004",
                branch_srt,
                "Fleet Helper",
                "Logistics",
                PaymentScheduleChoices.DAILY,
            )
            make_emp(
                "EMP-005",
                "Sunita Patel",
                "+919820010005",
                branch_gnd,
                "Quality Inspector",
                "QA",
                PaymentScheduleChoices.MONTHLY,
            )

            # 1. EMP-001 (DAILY): Historical rate change (₹650 -> ₹700 effective day_minus_3)
            create_compensation_profile(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "compensation_type": CompensationTypeChoices.DAILY,
                    "rate": Decimal("650.00"),
                    "effective_start_date": min(prev_month_start, day_minus_5) - timedelta(days=10),
                    "payment_frequency": PaymentScheduleChoices.DAILY,
                    "overtime_policy": OvertimePolicyChoices.FIXED_HOURLY,
                    "overtime_hourly_rate": Decimal("140.00"),
                    "half_day_policy": HalfDayPolicyChoices.RATIO,
                    "half_day_ratio": Decimal("0.500"),
                    "notes": "Initial daily wage rate",
                },
            )
            create_compensation_profile(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "compensation_type": CompensationTypeChoices.DAILY,
                    "rate": Decimal("700.00"),
                    "effective_start_date": day_minus_3,
                    "payment_frequency": PaymentScheduleChoices.DAILY,
                    "overtime_policy": OvertimePolicyChoices.FIXED_HOURLY,
                    "overtime_hourly_rate": Decimal("150.00"),
                    "half_day_policy": HalfDayPolicyChoices.RATIO,
                    "half_day_ratio": Decimal("0.500"),
                    "notes": "Annual skill revision (+50/day)",
                },
            )

            # 2. EMP-002 (HOURLY): ₹150/hr with 1.5x OT multiplier and break deduction
            create_compensation_profile(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_hourly.id,
                    "compensation_type": CompensationTypeChoices.HOURLY,
                    "rate": Decimal("150.00"),
                    "effective_start_date": prev_month_start,
                    "payment_frequency": PaymentScheduleChoices.WEEKLY,
                    "overtime_policy": OvertimePolicyChoices.MULTIPLIER,
                    "overtime_multiplier": Decimal("1.50"),
                    "deduct_breaks": True,
                    "notes": "Hourly workshop grade",
                },
            )

            # 3. EMP-003 (MONTHLY): ₹26,000 / 26 working days = ₹1,000/day, deduct absences
            create_compensation_profile(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_monthly.id,
                    "compensation_type": CompensationTypeChoices.MONTHLY,
                    "rate": Decimal("26000.00"),
                    "effective_start_date": prev_month_start,
                    "payment_frequency": PaymentScheduleChoices.MONTHLY,
                    "working_day_policy": WorkingDayPolicyChoices.FIXED_WORKING_DAYS,
                    "monthly_working_days": 26,
                    "deduct_unpaid_absence": True,
                    "half_day_ratio": Decimal("0.500"),
                    "notes": "Fixed 26-working-day supervisor salary",
                },
            )

            # 4. EMP-004 (DAILY): ₹600/day (ready for post-wage correction test on yesterday)
            create_compensation_profile(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_adjust.id,
                    "compensation_type": CompensationTypeChoices.DAILY,
                    "rate": Decimal("600.00"),
                    "effective_start_date": prev_month_start,
                    "payment_frequency": PaymentScheduleChoices.DAILY,
                    "overtime_policy": OvertimePolicyChoices.DISABLED,
                    "half_day_ratio": Decimal("0.500"),
                },
            )

            # Attendance for EMP-001 (Daily)
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": day_minus_5,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(18, 0),
                    "break_minutes": 60,
                    "notes": "Pre-revision shift (should generate ₹650)",
                },
            )
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": day_minus_3,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(20, 30),
                    "break_minutes": 30,
                    "notes": "11h worked -> ₹700 base + 3h OT (₹450)",
                },
            )
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": day_minus_2,
                    "status": AttendanceStatusChoices.HALF_DAY,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(13, 0),
                    "notes": "Half-day site shift (₹350)",
                },
            )
            # Marked TODAY without generating wages yet (ready for UI test!)
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": today,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(18, 0),
                    "break_minutes": 30,
                    "notes": "Today shift ready to generate wage",
                },
            )

            # Attendance for EMP-002 (Hourly)
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_hourly.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": day_minus_2,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(19, 30),
                    "break_minutes": 30,
                    "notes": "8h reg + 2h OT @ 1.5x",
                },
            )
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_hourly.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": day_minus_1,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(17, 30),
                    "break_minutes": 30,
                    "notes": "Exact 8h shift",
                },
            )
            # Marked TODAY with OT ready to generate in UI
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_hourly.id,
                    "branch_id": branch_gnd.id,
                    "attendance_date": today,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(19, 0),
                    "break_minutes": 30,
                    "notes": "Today 9.5h shift (1.5h OT)",
                },
            )

            # Attendance for EMP-003 (Monthly) in previous month & current month
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_monthly.id,
                    "branch_id": branch_srt.id,
                    "attendance_date": prev_month_start + timedelta(days=3),
                    "status": AttendanceStatusChoices.ABSENT,
                    "notes": "Unpaid absence day 1",
                },
            )
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_monthly.id,
                    "branch_id": branch_srt.id,
                    "attendance_date": prev_month_start + timedelta(days=10),
                    "status": AttendanceStatusChoices.ABSENT,
                    "notes": "Unpaid absence day 2",
                },
            )
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_monthly.id,
                    "branch_id": branch_srt.id,
                    "attendance_date": prev_month_start + timedelta(days=15),
                    "status": AttendanceStatusChoices.HALF_DAY,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(13, 0),
                    "notes": "Half day in previous month",
                },
            )
            # Current month absence ready for monthly run test from UI
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_monthly.id,
                    "branch_id": branch_srt.id,
                    "attendance_date": curr_month_start + timedelta(days=1),
                    "status": AttendanceStatusChoices.ABSENT,
                    "notes": "Current month absence (deduct ₹1,000 when generating this month)",
                },
            )

            # Attendance for EMP-004 (Daily) - yesterday marked & waged (ready to correct in UI!)
            mark_manual_attendance(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_adjust.id,
                    "branch_id": branch_srt.id,
                    "attendance_date": day_minus_1,
                    "status": AttendanceStatusChoices.PRESENT,
                    "check_in_time": time(9, 0),
                    "check_out_time": time(18, 0),
                    "break_minutes": 60,
                    "notes": "Correct to HALF_DAY in UI to see automatic wage adjustment",
                },
            )

            # Record an Advance & Bonus on Aarav Mehta (EMP-001)
            create_financial_transaction(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "transaction_type": TransactionTypeChoices.ADVANCE,
                    "amount": Decimal("2000.00"),
                    "reason": "Personal medical & travel advance",
                    "transaction_date": day_minus_3,
                    "payment_method": PaymentMethodChoices.UPI,
                },
            )
            create_financial_transaction(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "employee_id": emp_daily.id,
                    "transaction_type": TransactionTypeChoices.BONUS,
                    "amount": Decimal("500.00"),
                    "reason": "Zero-incident site safety award",
                    "transaction_date": day_minus_1,
                },
            )

            # Finalize previous month Payroll for Meera Nair (EMP-003) and record a partial payment
            prev_payroll, _ = preview_payroll(
                company=company,
                actor=admin_user,
                employee_id=emp_monthly.id,
                period_start=prev_month_start,
                period_end=prev_month_end,
                period_label=prev_month_str,
            )
            prev_payroll = finalize_payroll(
                company=company,
                payroll_id=prev_payroll.id,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
            )
            create_salary_payment(
                company=company,
                actor=admin_user,
                actor_role=RoleChoices.COMPANY_OWNER,
                data={
                    "payroll_record_id": prev_payroll.id,
                    "employee_id": emp_monthly.id,
                    "amount": Decimal("10000.00"),
                    "payment_method": PaymentMethodChoices.BANK_TRANSFER,
                    "payment_date": today,
                    "notes": "Partial previous-month settlement",
                },
            )

        self.stdout.write(self.style.SUCCESS("Consolidated demo database seeded successfully!"))
        self.stdout.write("Login Email: admin@wagetrack.demo | Password: DemoPassword123!")
        self.stdout.write(
            f"Today ({today}): EMP-001 (Daily + Adv/Bonus), EMP-002 (Hourly), EMP-003 (Monthly)."
        )
        self.stdout.write(
            f"Previous Month ({prev_month_str}): Finalized & partially paid for EMP-003."
        )
