import { Printer, Share2, Trash2 } from "lucide-react-native";
import {
  type ReactElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  type HostInstance,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { moveFocus } from "@/components/common/moveFocus";
import { withPressFeedback } from "@/components/common/pressFeedback";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { questionnaireExporter } from "@/hooks/questionnaireExport";
import type { QuestionnaireExporter } from "@/hooks/questionnaireExport.types";
import { useEscapeKey } from "@/hooks/useDismiss";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";

// 문진표 출력·보내기와 모두 지우기(2026-12-13 사용자 결정: 팩스 = PDF 공유 시트).
// ExportActions:
//   네이티브: questionnaire-print "인쇄"(시스템 인쇄 창) + questionnaire-share "PDF 공유 (팩스·이메일)"(기기에서 만든 PDF를 공유 시트로)
//   웹: questionnaire-print "인쇄·PDF 저장"(브라우저 인쇄 창)만. 어느 쪽인지는 어댑터의 canShare가 정한다.
//   안내 한 줄(받는 곳 확인). 실패하면 앱 안 글자(questionnaire-export-error, role="alert")로 알린다(Alert 금지 — 웹에서 동작하지 않음).
//   HTML은 누를 때 만든다(buildDocument). 앱이 직접 보내는 네트워크 요청은 없다.
// ClearAllAction: questionnaire-clear-all "모두 지우기" → 같은 자리의 확인 상자(questionnaire-clear-group, role="group", 이름 = 확인 문구)
//   + questionnaire-clear-confirm / questionnaire-clear-cancel. 아이 삭제 확인(ChildrenSection)과 같은 방식이다:
//   열면 확인 문구(웹은 확인 상자)로, 취소·확인하면 "모두 지우기" 버튼으로 포커스를 옮긴다. 새로 마운트되는 대상이라 웹은 커밋 직후,
//   네이티브는 대상의 onLayout에서 옮긴다(V-01). 웹 Escape는 취소와 같다(useEscapeKey).
// 색은 CONTRAST_PAIRS 등록 쌍: 인쇄 onPrimary on primary, 공유 chipText on chipBackground, 안내 textSecondary on background,
// 오류·확인 상자 dangerText on dangerSurface, 모두 지우기 danger on background, 확인 onDanger on danger, 취소 chipText on chipBackground.

export type ExportActionsProps = {
  /** 인쇄할 HTML 문서를 만든다(누를 때 부른다) */
  readonly buildDocument: () => string;
  /** 공유 창 제목·인쇄 iframe 이름 */
  readonly title: string;
  /** 테스트용 어댑터(기본: 플랫폼 어댑터) */
  readonly exporter?: QuestionnaireExporter;
};

type ExportKind = "print" | "share";

export function ExportActions({
  buildDocument,
  title,
  exporter = questionnaireExporter,
}: ExportActionsProps): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = (kind: ExportKind) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const html = buildDocument();
    const task =
      kind === "print"
        ? exporter.print(html, { title })
        : exporter.share(html, { title });
    task.then(
      () => {
        if (mounted.current) setBusy(false);
      },
      () => {
        if (!mounted.current) return;
        setBusy(false);
        setFailed(true);
      }
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.buttons}>
        <Pressable
          testID="questionnaire-print"
          role="button"
          aria-disabled={busy}
          onPress={() => run("print")}
          style={withPressFeedback([
            styles.button,
            { backgroundColor: tokens.primary },
          ])}
        >
          <Printer color={tokens.onPrimary} size={20} />
          <Text style={[styles.buttonLabel, { color: tokens.onPrimary }]}>
            {t(
              exporter.canShare
                ? "questionnaire.print"
                : "questionnaire.printWeb"
            )}
          </Text>
        </Pressable>
        {exporter.canShare ? (
          <Pressable
            testID="questionnaire-share"
            role="button"
            aria-disabled={busy}
            onPress={() => run("share")}
            style={withPressFeedback([
              styles.button,
              { backgroundColor: tokens.chipBackground },
            ])}
          >
            <Share2 color={tokens.chipText} size={20} />
            <Text style={[styles.buttonLabel, { color: tokens.chipText }]}>
              {t("questionnaire.share")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.hint, { color: tokens.textSecondary }]}>
        {t("questionnaire.exportHint")}
      </Text>
      {failed ? (
        <Text
          testID="questionnaire-export-error"
          role="alert"
          accessibilityLiveRegion="assertive"
          style={[
            styles.error,
            {
              color: tokens.dangerText,
              backgroundColor: tokens.dangerSurface,
            },
          ]}
        >
          {t("questionnaire.exportFailed")}
        </Text>
      ) : null}
    </View>
  );
}

/** 단계가 바뀐 뒤 포커스를 받을 대상: 열면 확인 문구(웹은 확인 상자), 닫으면 "모두 지우기" 버튼 */
type ClearFocusTarget = "question" | "button";

export type ClearAllActionProps = {
  readonly onConfirm: () => void;
};

/**
 * 버튼은 답이 없어도 끄지 않는다: 확인하면 답이 사라지고 같은 버튼으로 포커스가 돌아오는데, 그때 꺼진 버튼은 웹에서 포커스를 받지 못한다
 */
export function ClearAllAction({
  onConfirm,
}: ClearAllActionProps): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const [confirming, setConfirming] = useState(false);
  const questionId = useId();
  const buttonRef = useRef<HostInstance>(null);
  const boxRef = useRef<HostInstance>(null);
  const questionRef = useRef<HostInstance>(null);
  // 사용자가 단계를 바꿨을 때만 포커스를 옮긴다(첫 렌더에서는 옮기지 않는다)
  const pendingFocus = useRef<ClearFocusTarget | null>(null);

  const flushFocus = useCallback((target: ClearFocusTarget) => {
    if (pendingFocus.current !== target) return;
    pendingFocus.current = null;
    if (target === "question") {
      moveFocus(Platform.OS === "web" ? boxRef.current : questionRef.current);
      return;
    }
    moveFocus(buttonRef.current);
  }, []);

  useEffect(() => {
    const target = pendingFocus.current;
    if (target !== null && Platform.OS === "web") flushFocus(target);
  }, [confirming, flushFocus]);

  /** 네이티브 대상의 onLayout 핸들러. 웹은 effect가 이미 옮겼으므로 무시한다 */
  const focusAfterLayout = (target: ClearFocusTarget) => () => {
    if (Platform.OS !== "web") flushFocus(target);
  };

  const changeStep = (next: boolean) => {
    pendingFocus.current = next ? "question" : "button";
    setConfirming(next);
  };
  const escapeProps = useEscapeKey(confirming ? () => changeStep(false) : null);

  if (confirming) {
    return (
      <View
        ref={boxRef}
        testID="questionnaire-clear-group"
        role="group"
        aria-labelledby={questionId}
        tabIndex={-1}
        {...escapeProps}
        style={[
          styles.confirmBox,
          { backgroundColor: tokens.dangerSurface, borderColor: tokens.danger },
        ]}
      >
        <Text
          ref={questionRef}
          testID="questionnaire-clear-question"
          nativeID={questionId}
          onLayout={focusAfterLayout("question")}
          style={[styles.confirmText, { color: tokens.dangerText }]}
        >
          {t("questionnaire.clearAllConfirm")}
        </Text>
        <View style={styles.actions}>
          <Pressable
            testID="questionnaire-clear-confirm"
            role="button"
            onPress={() => {
              onConfirm();
              changeStep(false);
            }}
            style={withPressFeedback([
              styles.action,
              { backgroundColor: tokens.danger },
            ])}
          >
            <Text style={[styles.buttonLabel, { color: tokens.onDanger }]}>
              {t("settings.confirm")}
            </Text>
          </Pressable>
          <Pressable
            testID="questionnaire-clear-cancel"
            role="button"
            onPress={() => changeStep(false)}
            style={withPressFeedback([
              styles.action,
              { backgroundColor: tokens.chipBackground },
            ])}
          >
            <Text style={[styles.buttonLabel, { color: tokens.chipText }]}>
              {t("settings.cancel")}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <Pressable
      ref={buttonRef}
      testID="questionnaire-clear-all"
      role="button"
      onPress={() => changeStep(true)}
      onLayout={focusAfterLayout("button")}
      style={withPressFeedback([
        styles.clearAll,
        { borderColor: tokens.danger },
      ])}
    >
      <Trash2 color={tokens.danger} size={18} />
      <Text style={[styles.buttonLabel, { color: tokens.danger }]}>
        {t("questionnaire.clearAll")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { gap: SPACING.md },
  buttons: { gap: SPACING.sm },
  button: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.full,
  },
  buttonLabel: { fontSize: FONT_SIZE.md, fontWeight: "700" },
  hint: { fontSize: FONT_SIZE.sm, lineHeight: 23 },
  error: {
    fontSize: FONT_SIZE.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  clearAll: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderWidth: 1,
    borderRadius: RADIUS.full,
  },
  confirmBox: {
    gap: SPACING.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderRadius: RADIUS.md,
  },
  confirmText: { fontSize: FONT_SIZE.md },
  actions: { flexDirection: "row", gap: SPACING.md },
  action: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.full,
  },
});
