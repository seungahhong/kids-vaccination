// expo-notifications 수동 mock(U-09, jest.setup.ts가 연결). 네이티브 모듈 없이 접종 알림 예약을 검사한다.
// 기본: 권한은 아직 묻지 않음(다시 물을 수 있음), 요청하면 허용. 예약·취소는 성공만 한다.
// jest.setup.ts가 테스트마다 기본 구현을 복원하므로 테스트에서 mockResolvedValue 등으로 바꿔도 다음 테스트로 새지 않는다.

export enum AndroidImportance {
  DEFAULT = 3,
}

export enum IosAuthorizationStatus {
  NOT_DETERMINED = 0,
  DENIED = 1,
  AUTHORIZED = 2,
  PROVISIONAL = 3,
  EPHEMERAL = 4,
}

export enum PermissionStatus {
  GRANTED = "granted",
  UNDETERMINED = "undetermined",
  DENIED = "denied",
}

export enum SchedulableTriggerInputTypes {
  DATE = "date",
}

export const UNDETERMINED_PERMISSION = {
  status: "undetermined",
  granted: false,
  canAskAgain: true,
  expires: "never",
} as const;

export const GRANTED_PERMISSION = {
  status: "granted",
  granted: true,
  canAskAgain: true,
  expires: "never",
} as const;

export const getPermissionsAsync = jest.fn(() =>
  Promise.resolve(UNDETERMINED_PERMISSION)
);
export const requestPermissionsAsync = jest.fn(() =>
  Promise.resolve(GRANTED_PERMISSION)
);
export const setNotificationChannelAsync = jest.fn(() => Promise.resolve(null));
export const setNotificationHandler = jest.fn();
export const cancelAllScheduledNotificationsAsync = jest.fn(() =>
  Promise.resolve()
);
export const scheduleNotificationAsync = jest.fn(
  (request: { identifier?: string }) =>
    Promise.resolve(request.identifier ?? "id")
);
