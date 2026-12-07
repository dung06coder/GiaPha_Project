from datetime import date
from django.core.management.base import BaseCommand
from django.db import transaction
from genealogy.models import Clan, Branch, Member, Marriage, Event, User


class Command(BaseCommand):
    help = 'Tạo dữ liệu gia phả mẫu 4 đời (gắn vào Dòng họ Demo) kèm trường hợp đa thê để test UI/API'

    def handle(self, *args, **options):
        self.stdout.write("Đang làm sạch dữ liệu của Dòng họ Demo (nếu có)...")

        with transaction.atomic():
            admin_user = User.objects.filter(is_superuser=True).first()
            demo_clan, _ = Clan.objects.get_or_create(
                is_demo=True,
                defaults={
                    'name': 'Dòng họ Nguyễn (Gia phả Mẫu)',
                    'description': 'Dòng họ mẫu 4 đời dùng để trải nghiệm phả đồ truyền thống.',
                    'invite_code': 'DEMO-NGUYEN-2026',
                    'require_approval': False,
                    'created_by': admin_user,
                },
            )

            # Chỉ xóa dữ liệu thuộc dòng họ Demo, giữ nguyên các dòng họ khác
            Event.objects.filter(clan=demo_clan).delete()
            Marriage.objects.filter(clan=demo_clan).delete()
            Branch.objects.filter(clan=demo_clan).delete()
            Member.objects.filter(clan=demo_clan).delete()

            # --- ĐỜI 1: THỦY TỔ ---
            thuy_to = Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Văn Tổ",
                alias_name="Phúc Đức",
                gender=Member.GenderChoices.MALE,
                generation=1,
                is_alive=False,
                death_date_lunar_day=15,
                death_date_lunar_month=8,
                biography="Cụ Thủy tổ họ Nguyễn khai hoang lập ấp từ thế kỷ 18.",
            )
            vo_thuy_to = Member.objects.create(
                clan=demo_clan,
                full_name="Trần Thị Tổ",
                gender=Member.GenderChoices.FEMALE,
                generation=1,
                is_alive=False,
            )
            Marriage.objects.create(
                clan=demo_clan,
                husband=thuy_to,
                wife=vo_thuy_to,
                marriage_order=1,
                status=Marriage.StatusChoices.WIDOWED,
            )

            Event.objects.create(
                clan=demo_clan,
                title="Giỗ Cụ Thủy Tổ",
                event_type=Event.EventTypeChoices.DEATH_ANNIVERSARY,
                lunar_day=15,
                lunar_month=8,
                related_member=thuy_to,
            )

            chi_truong = Branch.objects.create(
                clan=demo_clan,
                name="Chi Trưởng",
                founder=thuy_to,
                description="Chi lớn nhất do con cả kế thừa.",
            )
            thuy_to.branch = chi_truong
            thuy_to.save()

            # --- ĐỜI 2: ĐA THÊ (1 ÔNG 2 BÀ) ---
            truong_nam_doi_2 = Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Văn Hai",
                gender=Member.GenderChoices.MALE,
                generation=2,
                branch=chi_truong,
                father=thuy_to,
                mother=vo_thuy_to,
                birth_order=1,
                is_alive=False,
            )
            ba_ca = Member.objects.create(
                clan=demo_clan,
                full_name="Lê Thị Cả",
                gender=Member.GenderChoices.FEMALE,
                generation=2,
                is_alive=False,
            )
            Marriage.objects.create(clan=demo_clan, husband=truong_nam_doi_2, wife=ba_ca, marriage_order=1)

            ba_hai = Member.objects.create(
                clan=demo_clan,
                full_name="Phạm Thị Hai",
                gender=Member.GenderChoices.FEMALE,
                generation=2,
                is_alive=False,
            )
            Marriage.objects.create(clan=demo_clan, husband=truong_nam_doi_2, wife=ba_hai, marriage_order=2)

            # --- ĐỜI 3: CON CỦA 2 BÀ ---
            con_trai_1_baca = Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Văn Ba Trưởng",
                gender=Member.GenderChoices.MALE,
                generation=3,
                branch=chi_truong,
                father=truong_nam_doi_2,
                mother=ba_ca,
                birth_order=1,
                is_alive=True,
                birth_date_solar=date(1965, 5, 20),
            )
            Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Văn Ba Thứ",
                gender=Member.GenderChoices.MALE,
                generation=3,
                branch=chi_truong,
                father=truong_nam_doi_2,
                mother=ba_ca,
                birth_order=2,
                is_alive=True,
            )
            Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Thị Ba Nữ",
                gender=Member.GenderChoices.FEMALE,
                generation=3,
                branch=chi_truong,
                father=truong_nam_doi_2,
                mother=ba_ca,
                birth_order=3,
                is_alive=True,
            )
            Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Văn Ba Út",
                gender=Member.GenderChoices.MALE,
                generation=3,
                branch=chi_truong,
                father=truong_nam_doi_2,
                mother=ba_hai,
                birth_order=4,
                is_alive=True,
            )

            vo_ba_truong = Member.objects.create(
                clan=demo_clan,
                full_name="Vũ Thị Trưởng",
                gender=Member.GenderChoices.FEMALE,
                generation=3,
                is_alive=True,
            )
            Marriage.objects.create(clan=demo_clan, husband=con_trai_1_baca, wife=vo_ba_truong, marriage_order=1)

            # --- ĐỜI 4: THẾ HỆ TRẺ ---
            Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Văn Bốn Đích",
                gender=Member.GenderChoices.MALE,
                generation=4,
                branch=chi_truong,
                father=con_trai_1_baca,
                mother=vo_ba_truong,
                birth_order=1,
                is_alive=True,
                birth_date_solar=date(1995, 10, 15),
            )
            Member.objects.create(
                clan=demo_clan,
                full_name="Nguyễn Thị Bốn Gái",
                gender=Member.GenderChoices.FEMALE,
                generation=4,
                branch=chi_truong,
                father=con_trai_1_baca,
                mother=vo_ba_truong,
                birth_order=2,
                is_alive=True,
                birth_date_solar=date(1998, 12, 1),
            )

            if admin_user and not admin_user.clan:
                admin_user.clan = demo_clan
                admin_user.membership_status = User.MembershipStatusChoices.APPROVED
                admin_user.save()

        self.stdout.write(self.style.SUCCESS(f"Đã tạo dữ liệu gia phả mẫu 4 đời cho {demo_clan} thành công!"))