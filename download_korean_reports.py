"""
국내 매출 500대 기업의 사업보고서 및 감사보고서 다운로드
DART(전자공시시스템) OpenAPI 사용
"""

import os
import time
import zipfile
import io
import requests
import json
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv
from tqdm import tqdm
import xml.etree.ElementTree as ET

# 환경 변수 로드
load_dotenv()

class DARTReportDownloader:
    """DART 전자공시시스템 보고서 다운로더"""

    def __init__(self, api_key):
        self.api_key = api_key
        self.base_url = "https://opendart.fss.or.kr/api"
        self.corp_codes = {}
        self.download_dir = Path("dart_reports")
        self.download_dir.mkdir(exist_ok=True)

    def get_corp_code_list(self):
        """전체 공시대상 회사 목록 및 고유번호 다운로드"""
        print("기업 코드 리스트를 다운로드 중...")
        url = f"{self.base_url}/corpCode.xml"
        params = {"crtfc_key": self.api_key}

        try:
            response = requests.get(url, params=params, timeout=30)
            response.raise_for_status()

            # ZIP 파일 압축 해제
            z = zipfile.ZipFile(io.BytesIO(response.content))
            xml_data = z.read('CORPCODE.xml')

            # XML 파싱
            root = ET.fromstring(xml_data)
            corp_list = []

            for corp in root.findall('list'):
                corp_code = corp.find('corp_code').text
                corp_name = corp.find('corp_name').text
                stock_code = corp.find('stock_code').text

                # 상장기업만 선택 (stock_code가 있는 경우)
                if stock_code and stock_code.strip():
                    corp_list.append({
                        'corp_code': corp_code,
                        'corp_name': corp_name,
                        'stock_code': stock_code
                    })
                    self.corp_codes[corp_name] = corp_code

            print(f"총 {len(corp_list)}개 상장기업 정보 로드 완료")
            return corp_list

        except Exception as e:
            print(f"기업 코드 다운로드 실패: {e}")
            return []

    def get_company_info(self, corp_code):
        """기업 재무정보 조회 (매출액 등)"""
        url = f"{self.base_url}/fnlttSinglAcntAll.json"
        params = {
            "crtfc_key": self.api_key,
            "corp_code": corp_code,
            "bsns_year": str(datetime.now().year - 1),  # 전년도
            "reprt_code": "11011",  # 사업보고서
            "fs_div": "CFS"  # 연결재무제표
        }

        try:
            response = requests.get(url, params=params, timeout=30)
            data = response.json()

            if data['status'] == '000':
                # 매출액 찾기
                for item in data.get('list', []):
                    if '매출액' in item.get('account_nm', ''):
                        return {
                            'revenue': int(item.get('thstrm_amount', 0).replace(',', '') or 0)
                        }
            return {'revenue': 0}

        except Exception as e:
            return {'revenue': 0}

    def get_top_companies_by_revenue(self, corp_list, top_n=500):
        """매출액 기준 상위 N개 기업 선정"""
        print(f"\n매출액 기준 상위 {top_n}개 기업 선정 중...")
        companies_with_revenue = []

        for idx, corp in enumerate(tqdm(corp_list, desc="재무정보 조회")):
            # API 호출 제한 고려 (초당 최대 요청 수 제한)
            if idx > 0 and idx % 10 == 0:
                time.sleep(1)

            info = self.get_company_info(corp['corp_code'])
            companies_with_revenue.append({
                **corp,
                'revenue': info['revenue']
            })

        # 매출액 기준 내림차순 정렬
        companies_with_revenue.sort(key=lambda x: x['revenue'], reverse=True)
        top_companies = companies_with_revenue[:top_n]

        print(f"\n상위 {len(top_companies)}개 기업 선정 완료")
        print(f"1위: {top_companies[0]['corp_name']} - 매출액: {top_companies[0]['revenue']:,}원")
        if len(top_companies) >= top_n:
            print(f"{top_n}위: {top_companies[top_n-1]['corp_name']} - 매출액: {top_companies[top_n-1]['revenue']:,}원")

        return top_companies

    def search_reports(self, corp_code, corp_name, year=None):
        """특정 기업의 보고서 검색"""
        if year is None:
            year = datetime.now().year - 1

        url = f"{self.base_url}/list.json"

        reports = []

        # 사업보고서 검색
        params = {
            "crtfc_key": self.api_key,
            "corp_code": corp_code,
            "bgn_de": f"{year}0101",
            "end_de": f"{year}1231",
            "pblntf_ty": "A",  # 정기공시
        }

        try:
            response = requests.get(url, params=params, timeout=30)
            data = response.json()

            if data['status'] == '000' and 'list' in data:
                for item in data['list']:
                    report_nm = item.get('report_nm', '')
                    # 사업보고서 또는 감사보고서 필터링
                    if '사업보고서' in report_nm or '감사보고서' in report_nm:
                        reports.append({
                            'corp_name': corp_name,
                            'corp_code': corp_code,
                            'rcept_no': item.get('rcept_no'),
                            'report_nm': report_nm,
                            'rcept_dt': item.get('rcept_dt'),
                            'flr_nm': item.get('flr_nm')
                        })

            return reports

        except Exception as e:
            print(f"{corp_name} 보고서 검색 실패: {e}")
            return []

    def download_report(self, rcept_no, corp_name, report_nm):
        """보고서 문서 다운로드"""
        url = f"{self.base_url}/document.xml"
        params = {
            "crtfc_key": self.api_key,
            "rcept_no": rcept_no
        }

        try:
            # 기업별 디렉토리 생성
            corp_dir = self.download_dir / corp_name.replace('/', '_')
            corp_dir.mkdir(exist_ok=True)

            # 파일명 생성 (특수문자 제거)
            safe_filename = f"{report_nm}_{rcept_no}.xml".replace('/', '_').replace('\\', '_')
            file_path = corp_dir / safe_filename

            response = requests.get(url, params=params, timeout=30)
            response.raise_for_status()

            # 파일 저장
            with open(file_path, 'wb') as f:
                f.write(response.content)

            return True

        except Exception as e:
            print(f"  다운로드 실패 ({report_nm}): {e}")
            return False

    def download_all_reports(self, companies, year=None):
        """모든 기업의 보고서 다운로드"""
        if year is None:
            year = datetime.now().year - 1

        print(f"\n{year}년 보고서 다운로드 시작...")
        total_downloaded = 0

        for idx, company in enumerate(companies):
            corp_name = company['corp_name']
            corp_code = company['corp_code']

            print(f"\n[{idx+1}/{len(companies)}] {corp_name} 처리 중...")

            # 보고서 검색
            reports = self.search_reports(corp_code, corp_name, year)

            if not reports:
                print(f"  보고서 없음")
                continue

            print(f"  {len(reports)}개 보고서 발견")

            # 각 보고서 다운로드
            for report in reports:
                print(f"  다운로드 중: {report['report_nm']}")
                if self.download_report(
                    report['rcept_no'],
                    corp_name,
                    report['report_nm']
                ):
                    total_downloaded += 1

                # API 호출 제한 고려
                time.sleep(0.5)

            # 기업간 딜레이
            if idx < len(companies) - 1:
                time.sleep(1)

        print(f"\n다운로드 완료! 총 {total_downloaded}개 보고서 다운로드됨")
        print(f"저장 위치: {self.download_dir.absolute()}")


def main():
    """메인 실행 함수"""
    # API 키 확인
    api_key = os.getenv('DART_API_KEY')

    if not api_key or api_key == 'your_api_key_here':
        print("=" * 60)
        print("DART API 키가 설정되지 않았습니다!")
        print("=" * 60)
        print("\n1. https://opendart.fss.or.kr/ 에서 API 키를 발급받으세요")
        print("2. .env 파일을 생성하고 다음 내용을 추가하세요:")
        print("   DART_API_KEY=발급받은_API_키")
        print("\n또는 .env.example 파일을 .env로 복사하여 수정하세요:")
        print("   cp .env.example .env")
        print("=" * 60)
        return

    print("=" * 60)
    print("국내 매출 500대 기업 보고서 다운로드")
    print("=" * 60)

    downloader = DARTReportDownloader(api_key)

    # 1. 전체 상장기업 리스트 가져오기
    corp_list = downloader.get_corp_code_list()

    if not corp_list:
        print("기업 리스트를 가져올 수 없습니다.")
        return

    # 2. 매출액 기준 상위 500개 기업 선정
    # 주의: 전체 기업의 재무정보를 조회하는데 시간이 오래 걸릴 수 있습니다
    # 테스트를 위해 먼저 소수의 기업으로 테스트해보세요

    print("\n옵션을 선택하세요:")
    print("1. 매출액 기준 상위 500개 기업 (시간이 오래 걸림)")
    print("2. 테스트용: 상위 10개 기업만")
    print("3. 특정 기업만 (기업명 입력)")

    choice = input("\n선택 (1/2/3): ").strip()

    if choice == '1':
        top_companies = downloader.get_top_companies_by_revenue(corp_list, 500)
    elif choice == '2':
        print("\n테스트 모드: 상위 10개 기업만 처리합니다")
        top_companies = downloader.get_top_companies_by_revenue(corp_list[:100], 10)
    elif choice == '3':
        corp_name = input("기업명을 입력하세요: ").strip()
        top_companies = [corp for corp in corp_list if corp_name in corp['corp_name']]
        if not top_companies:
            print(f"'{corp_name}'을 포함하는 기업을 찾을 수 없습니다.")
            return
        print(f"\n{len(top_companies)}개 기업 발견:")
        for corp in top_companies:
            print(f"  - {corp['corp_name']}")
    else:
        print("잘못된 선택입니다.")
        return

    if not top_companies:
        print("선택된 기업이 없습니다.")
        return

    # 3. 연도 선택
    year = input(f"\n다운로드할 보고서 연도 (기본값: {datetime.now().year - 1}): ").strip()
    if not year:
        year = datetime.now().year - 1
    else:
        year = int(year)

    # 4. 보고서 다운로드
    downloader.download_all_reports(top_companies, year)


if __name__ == "__main__":
    main()
