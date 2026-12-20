# 접종·검진 데이터(`vaccinations.json`·`checkups.json`)를 고칠 때

이 폴더의 파일을 다룰 때만 읽히는 안내다. 공통 규칙은 루트 `CLAUDE.md`에 있다.

1. 4개 언어(ko·en·ja·zh) 텍스트를 모두 채운다. 모듈이 로드될 때 `loadVaccinations`가 구조를 검증하고, 실패하면 앱이 시작되지 않는다. 이 파일은 `.prettierignore` 대상이므로 서식을 직접 맞춘다.
2. `doseNumber`는 백신 안에서 유일해야 한다. 일정 id·React key·testID가 모두 `${id}-${doseNumber}`이기 때문이다. 회차만 분류가 다르면 dose에 `category`를 둔다.
3. 시작일이 같은 회차는 JSON 배열 순서대로 정렬된다(`generateSchedule`의 2단 키). 새 백신을 어디에 넣느냐에 따라 같은 월령 그룹 안의 카드 순서가 정해진다.
4. 수치가 바뀌는 단언은 목록으로 외우지 말고 검색해서 찾는다. 테스트들은 고정 시각(2026-10-18)과 생년월일 2026-04-30·2024-01-15 같은 픽스처로 다음 값을 단언한다.
   - 총 카드 수와 종 수
   - 상태별 개수(지남/곧 접종/예정)
   - 월령 그룹 헤더와 그룹별 카드 수 배열
   - 필수/선택 배지 개수
   - 필터별 카드 수

   먼저 `npm run test:ci`와 `npm run e2e`를 돌려 실패하는 단언을 따라가며 기대값을 새 데이터로 다시 계산한다. 단언을 고쳐도 테스트 **제목** 속 수치("카드 41개", "13·8·20")는 옛 값으로 남는다. 그래서 옛 총계를 숫자 경계로 검색해 마저 고친다. 예: `grep -rnE "(^|[^0-9.-])41([^0-9]|$)|14종" app src e2e public README.md`
   - `public/index.html`의 "N종·N회차" 문구는 `src/__test__/html-template.test.ts`가 JSON과 대조하므로 테스트 실패로 드러난다.

5. 인플루엔자 지원 연령과 HPV 남아 대상 출생 연도는 해마다 바뀐다. 출처는 질병관리청 국가예방접종 지침과 대한소아과학회 권장 일정이다.
6. 출처와 다시 대조했으면 JSON 맨 위 `updatedAt`을 그날로 고친다. 면책 문구 아래 줄(`disclaimer-source`)이 이 날짜를 "최종 업데이트"로 보여 준다. 지침 연도가 바뀌면 4개 언어 `common.dataSource`의 "2026년"도 함께 고친다. 면책 문구 `common.disclaimer`는 AC-16.4가 원문으로 고정하므로 건드리지 않는다. 일정 화면 제목 아래 안내 줄의 출처 링크 주소는 `src/lib/dataSources.ts`에 있다(기관 누리집 첫 화면이라 보통 고칠 일이 없다).
7. 검진 데이터 `checkups.json`(2026-12-10)은 목록 키가 `checkups`이고 항목마다 `kind`(`checkup`·`dental`)가 있다. 질병·부작용은 두지 않는다. 기간 규칙은 회차의 `recommendedAge.period`(`days`·`throughMaxMonth`·`schoolYear`)이고, 학년처럼 "n차"가 맞지 않는 회차는 `title`(4개 언어)을 둔다. 이 파일은 `.prettierignore` 대상이 아니라 Prettier가 서식을 맞춘다. id는 접종 id와 겹치면 안 되고(로드할 때 throw), 소문자 영숫자 조각을 하이픈으로 이은 형식이어야 한다(완료 기록 형식). 검진을 더하거나 빼면 일정 화면 카드 수(지금 접종 41 + 검진 20 = 61)를 단언하는 jest·E2E 기대값도 바뀐다.
