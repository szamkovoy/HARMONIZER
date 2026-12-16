import {DayCourseCards} from "@/modules/courses/CourseCards";
import { useFocusEffect } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { AccountGateDialog, useAccess, type FeatureKey } from "@/modules/access";
import { useAuth } from "@/modules/auth";
import {
  CHAKRA_SEGMENT_COLORS,
  DonutChart,
  DonutVisibilityProvider,
  useDonutScrollProps,
  useDonutVisibilityRefresh,
  type DonutSegmentInput,
} from "@/modules/charts";
import { Communicator } from "@/modules/communicator/ui/Communicator";
import { getDayStrings, mapDateLabelKind, type DayStrings } from "@/modules/day/i18n/day";
import { useAppLocale, type AppLocale } from "@/modules/i18n";
import { localizeLifeSphereLabel } from "@/modules/life-spheres/labels";
import { getPracticeCatalog } from "@/modules/practices";
import type { PracticeCatalog, PracticeSummary } from "@/modules/practices/core/types";
import { getPracticeCatalogStrings } from "@/modules/practices/i18n/practices";
import { PracticeCard } from "@/modules/practices/ui/PracticeCard";
import { launchPractice } from "@/modules/practices/ui/launchPractice";
import { useAsanaRemotePlayLauncher } from "@/modules/practices/ui/useAsanaRemotePlayLauncher";
import { AssistantModalShell } from "@/modules/ui/AssistantModalShell";
import { AppButton } from "@/modules/ui/AppButton";
import { AppText } from "@/modules/ui/AppText";
import { ScreenHeader } from "@/modules/ui/ScreenHeader";
import { SurfaceCardTitleRow } from "@/modules/ui/SurfaceCardTitleRow";
import { SurfaceHelpModal } from "@/modules/ui/SurfaceHelpModal";
import { SURFACE_CARD } from "@/modules/ui/surfaceCard";
import { TabScreenLayout, TabScrollView } from "@/modules/ui/TabScreenLayout";
import { useTheme } from "@/modules/ui/theme";
import type { DayHealthContext } from "@/services/dayHealthContext";
import { buildSummarizingHealthSnapshot } from "@/services/summarizingHealthContext";
import {
  cancelPendingDayPractice,
  deleteDayAction,
  loadDayPlan,
  renameDayAction,
  savePendingDayPractice,
  type DayAction,
  type DayPlan,
  type DayPracticeOffer,
  type DaySection,
  type DaySphereStat,
} from "@/services/dayPlan";
import {
  clearPrefetchedDayPlan,
  consumeDayPlanStale,
  peekPrefetchedDayPlan,
  subscribePrefetchedDayPlan,
} from "@/services/dayPlanReloadRequest";
import { isDayPlanCurrent, loadCachedDayPlan, peekCachedDayPlan } from "@/services/dayPlanCache";
import { logRuntimeEvent } from "@/services/runtimeDiagnostics";

const dayActionChevronIcon = require("@/assets/icons/day_action_chevron.png");
const dayActionPencilIcon = require("@/assets/icons/day_action_pencil.png");
const dayActionTrashIcon = require("@/assets/icons/day_action_trash.png");

type AssistantMode = "plan" | "add" | "summary";
type PracticeMenuLevel = "closed" | "root" | "breath" | "yoga";

type AssistantDayAction = {
  id: string;
  title: string;
  status: string;
  localDate: string;
};

/** Frozen snapshot for one assistant modal open — survives background day-plan refresh. */
type AssistantSession = {
  sessionKey: number;
  mode: AssistantMode;
  dayTabMode: AssistantMode;
  daySummaryRequested: boolean;
  workingLocalDate: string;
  timeZone: string;
  dayActions: AssistantDayAction[];
  dayPractices: DaySection["practices"];
  dayHealthContext: DayHealthContext | null;
};

function buildAssistantActions(plan: DayPlan, mode: AssistantMode): AssistantDayAction[] {
  const sections =
    mode === "summary"
      ? summarySections(plan)
      : currentDaySection(plan)
        ? [currentDaySection(plan)!]
        : [];
  return sections.flatMap((section) =>
    section.actions.map((action) => ({
      id: action.id,
      title: action.title,
      status: action.status,
      localDate: section.localDate,
    })),
  );
}

function buildAssistantSession(
  plan: DayPlan,
  mode: AssistantMode,
  health: DayHealthContext | null,
  sessionKey: number,
  strings: DayStrings,
): AssistantSession {
  const summaryTargetLocalDate = plan.summaryTargetLocalDate ?? plan.currentLocalDate;
  const overdueSummaryStartsFullFlow = mode === "summary" && plan.mode === "overdue_summary";
  return {
    sessionKey,
    mode,
    dayTabMode: overdueSummaryStartsFullFlow ? "plan" : mode,
    daySummaryRequested: mode === "summary" && !overdueSummaryStartsFullFlow,
    workingLocalDate: mode === "summary" ? summaryTargetLocalDate : plan.currentLocalDate,
    timeZone: plan.timezone,
    dayActions: buildAssistantActions(plan, mode),
    dayPractices:
      mode === "summary"
        ? summaryPracticesForAssistant(plan, strings)
        : (currentDaySection(plan)?.practices ?? []),
    dayHealthContext: mode === "summary" ? health : null,
  };
}

function sphereStatsToDonutSegments(stats: DaySphereStat[], locale: AppLocale): DonutSegmentInput[] {
  return stats.map((item) => ({
    id: item.id,
    value: item.value,
    color: CHAKRA_SEGMENT_COLORS[item.id - 1] ?? CHAKRA_SEGMENT_COLORS[0],
    label: localizeLifeSphereLabel(item.id, item.title, locale),
  }));
}

function formatDayHeaderDateLabel(section: DaySection, strings: DayStrings): string {
  return strings.formatDateHeader(section.localDate, mapDateLabelKind(section.dateLabelKind));
}

function resolveDayTabHeaderTitle(plan: DayPlan | null, strings: DayStrings): string {
  if (!plan) return strings.screenTitle;

  if (plan.mode !== "overdue_summary") {
    const section = currentDaySection(plan);
    if (section) return formatDayHeaderDateLabel(section, strings);
  }

  return strings.formatDateHeader(plan.currentLocalDate, "today");
}

function formatPracticeLineTime(value: string, strings: DayStrings) {
  return strings.formatTime(value);
}

function formatPracticeDuration(seconds: number | null, strings: DayStrings) {
  if (!seconds || seconds <= 0) return "";
  return strings.formatDurationMinutes(Math.max(1, Math.round(seconds / 60)));
}

function compactActionTitle(value: string) {
  return value.trim();
}

function dayTargetChakra(plan: DayPlan | null): 1 | 2 | 3 | 4 | 5 | 6 | 7 | null {
  const raw = Number(plan?.forecast?.day_target_chakra);
  return Number.isInteger(raw) && raw >= 1 && raw <= 7 ? raw as 1 | 2 | 3 | 4 | 5 | 6 | 7 : null;
}

function currentDaySection(plan: DayPlan | null): DaySection | null {
  if (!plan) return null;
  return plan.sections.find((section) => section.localDate === plan.currentLocalDate) ?? plan.sections[0] ?? null;
}

function summarySections(plan: DayPlan | null): DaySection[] {
  if (!plan) return [];
  if (plan.mode === "overdue_summary") return plan.sections;
  const todaySection = currentDaySection(plan);
  return todaySection ? [todaySection] : [];
}

function summaryPracticesForAssistant(plan: DayPlan, strings: DayStrings): DayPlan["sections"][number]["practices"] {
  const sections = summarySections(plan);
  const includeDatePrefix = sections.length > 1;
  return sections.flatMap((section) =>
    section.practices.map((practice) => ({
      ...practice,
      title: includeDatePrefix
        ? `${strings.formatDateHeader(section.localDate, mapDateLabelKind(section.dateLabelKind))}: ${practice.title}`
        : practice.title,
    })),
  );
}

function practiceForDayTarget(practice: PracticeSummary, target: 1 | 2 | 3 | 4 | 5 | 6 | 7 | null): PracticeSummary {
  if (!target || practice.kind === "yoga") return practice;
  return {
    ...practice,
    primaryChakra: target,
    chakraIds: [target],
    launch: {
      ...practice.launch,
      chakra: target,
    } as PracticeSummary["launch"],
  };
}

function isOptimisticPracticeOfferId(id: string): boolean {
  return id.startsWith("optimistic-");
}

function buildPendingPracticeOffer(practice: PracticeSummary, optimisticId: string): DayPracticeOffer {
  return {
    id: optimisticId,
    practice_kind: practice.kind,
    practice_id: practice.id,
    practice_slug: practice.slug,
    title: practice.title,
    duration_sec: practice.defaultDurationSec ?? null,
    launch: practice.launch,
    practice_summary: practice,
    status: "pending",
    created_at: new Date().toISOString(),
  };
}

/** Keep Day mode in sync when pending practice appears/disappears without a full reload. */
function planWithPendingPractice(plan: DayPlan, pendingPractice: DayPracticeOffer | null): DayPlan {
  if (plan.mode === "overdue_summary") {
    return { ...plan, pendingPractice };
  }
  const sectionHasContent = plan.sections.some(
    (section) => section.actions.length > 0 || section.practices.length > 0,
  );
  const mode = sectionHasContent || pendingPractice ? "current_day" : "empty_today";
  return { ...plan, pendingPractice, mode };
}

function planWithRenamedAction(plan: DayPlan, actionId: string, title: string): DayPlan {
  return {
    ...plan,
    sections: plan.sections.map((section) => ({
      ...section,
      actions: section.actions.map((action) =>
        action.id === actionId ? { ...action, title } : action,
      ),
    })),
  };
}

function planWithoutAction(plan: DayPlan, actionId: string): DayPlan {
  const sections = plan.sections.map((section) => ({
    ...section,
    actions: section.actions.filter((action) => action.id !== actionId),
  }));
  const hasOpenActions = sections.some((section) =>
    section.actions.some((action) => action.status !== "summarized"),
  );
  return {
    ...plan,
    sections,
    // Approximate until silent refresh syncs server-derived flags/sphere chart.
    canSummarizeCurrentDay: plan.canSummarizeCurrentDay && hasOpenActions,
  };
}

function DayActionRow({
  action,
  onRename,
  onDelete,
  readonly = false,
  strings,
}: {
  action: DayAction;
  onRename: (actionId: string, title: string) => void;
  onDelete: (actionId: string) => void;
  readonly?: boolean;
  strings: DayStrings;
}) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(action.title);
  const inputRef = useRef<TextInput>(null);
  const summarized = action.status === "summarized";

  useEffect(() => {
    if (!editing) setDraft(action.title);
  }, [action.title, editing]);

  const save = () => {
    const next = draft.trim();
    if (!next || next === action.title) {
      setEditing(false);
      setDraft(action.title);
      return;
    }
    setEditing(false);
    onRename(action.id, next);
  };

  const remove = () => {
    Alert.alert(strings.deleteActionTitle, strings.deleteActionMessage, [
      { text: strings.cancelButton, style: "cancel" },
      {
        text: strings.deleteButton,
        style: "destructive",
        onPress: () => onDelete(action.id),
      },
    ]);
  };

  return (
    <View
      style={[
        styles.actionCard,
        {
          backgroundColor: "transparent",
          opacity: summarized ? 0.72 : 1,
        },
      ]}
    >
      <Pressable style={styles.actionMainRow} onPress={() => { if (!readonly) setExpanded((value) => !value); }}>
        <View style={styles.actionTitleBlock}>
          {editing ? (
            <TextInput
              ref={inputRef}
              value={draft}
              onChangeText={setDraft}
              autoFocus
              onFocus={() => {
                requestAnimationFrame(() => {
                  inputRef.current?.setNativeProps({ selection: { start: 0, end: 0 } });
                });
              }}
              style={[
                styles.actionInput,
                {
                  color: theme.colors.textPrimary,
                  borderColor: theme.colors.surfaceBorder,
                  backgroundColor: theme.colors.surfaceElevated,
                },
              ]}
            />
          ) : (
            <AppText variant="screenHint" tone={summarized ? "faint" : "primary"}>
              {compactActionTitle(action.explicitTimeText ? `${action.explicitTimeText} ${action.title}` : action.title)}
            </AppText>
          )}
        </View>
        {!readonly && !summarized && !editing ? (
          <View style={styles.actionIcons}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? strings.hideRecommendationA11y : strings.showRecommendationA11y}
              onPress={() => setExpanded((value) => !value)}
              style={styles.iconButton}
            >
              <Image
                source={dayActionChevronIcon}
                style={[
                  styles.actionChevronIcon,
                  { tintColor: theme.colors.accent },
                  expanded ? styles.actionChevronIconExpanded : null,
                ]}
                resizeMode="contain"
              />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={strings.editActionA11y} onPress={() => setEditing(true)} style={styles.iconButton}>
              <Image
                source={dayActionPencilIcon}
                style={[styles.actionGlyphIcon, { tintColor: theme.colors.textMuted }]}
                resizeMode="contain"
              />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={strings.deleteActionA11y} onPress={remove} style={styles.iconButton}>
              <Image
                source={dayActionTrashIcon}
                style={[styles.actionGlyphIcon, { tintColor: theme.colors.textMuted }]}
                resizeMode="contain"
              />
            </Pressable>
          </View>
        ) : null}
        {summarized && !editing ? (
          <AppText variant="buttonLabel" tone="accent" style={styles.doneIcon}>✓</AppText>
        ) : null}
      </Pressable>
      {editing ? (
        <View style={styles.editActions}>
          <AppButton label={strings.saveButton} onPress={save} style={styles.smallButton} />
          <AppButton label={strings.cancelButton} variant="secondary" onPress={() => {
            setDraft(action.title);
            setEditing(false);
          }} style={styles.smallButton} />
        </View>
      ) : null}
      {expanded && !editing && !readonly ? (
        <AppText variant="screenHint" tone="muted" style={styles.actionRecommendation}>
          {action.recommendation ?? strings.actionRecommendationFallback}
        </AppText>
      ) : null}
    </View>
  );
}

function AssistantModal({
  visible,
  session,
  onClose,
  onPracticeOffered,
  onAssistantMessage,
  onPracticeStarted,
  strings,
  appLocale,
}: {
  visible: boolean;
  session: AssistantSession | null;
  onClose: () => void;
  onPracticeOffered: (practice: PracticeSummary) => void | Promise<void>;
  onAssistantMessage?: (message: { meta?: Record<string, unknown> }) => void;
  onPracticeStarted: () => void;
  strings: DayStrings;
  appLocale: AppLocale;
}) {
  const { access } = useAccess();
  const [practiceHandoff, setPracticeHandoff] = useState(false);

  const finishPracticeLaunch = useCallback(() => {
    setPracticeHandoff(false);
    onPracticeStarted();
  }, [onPracticeStarted]);

  useEffect(() => {
    if (visible) return;
    setPracticeHandoff(false);
  }, [visible]);

  if (!visible || !session) return null;
  return (
    <AssistantModalShell
      visible={visible}
      title={strings.assistantTitle}
      closeLabel={strings.closeButton}
      handoffVisible={practiceHandoff}
      onClose={onClose}
    >
      <Communicator
        key={`day-assistant-${session.sessionKey}`}
        systemPrompt={strings.assistantSystemPrompt}
        locale={appLocale}
        useCase="daily_dialog"
        entrySource="day"
        startFreshSession
        triggerMeta={{
          dayTabMode: session.dayTabMode,
          workingLocalDate: session.workingLocalDate,
          timeZone: session.timeZone,
          daySummaryRequested: session.daySummaryRequested,
          dayActions: session.dayActions,
          dayPractices: session.dayPractices,
          dayHealthContext: session.dayHealthContext,
          ...(access.source === "dev_override" ? { devAccessTierOverride: access.tier } : {}),
        }}
        memoryWindow={24}
        onPracticeOffered={onPracticeOffered}
        onPracticeLaunchStart={() => setPracticeHandoff(true)}
        onPracticeLaunchAbort={() => setPracticeHandoff(false)}
        onPracticePicked={finishPracticeLaunch}
        onMessage={(message) => {
          if (message.role === "assistant") {
            onAssistantMessage?.(message);
          }
        }}
        onRequestClose={onClose}
      />
    </AssistantModalShell>
  );
}

function chooseYogaByBucket(catalog: PracticeCatalog, bucket: "20-30" | "31-40" | "41-50" | "50+") {
  const [min, max] =
    bucket === "20-30" ? [20, 30] :
    bucket === "31-40" ? [31, 40] :
    bucket === "41-50" ? [41, 50] :
    [51, Number.POSITIVE_INFINITY];
  return catalog.yoga.find((practice) => {
    const minutes = practice.defaultDurationSec ? Math.round(practice.defaultDurationSec / 60) : 0;
    return minutes >= min && minutes <= max;
  }) ?? catalog.yoga[0] ?? null;
}

function featureKeyForPracticeKind(kind: PracticeSummary["kind"]): FeatureKey {
  if (kind === "meditation") return "meditations";
  if (kind === "breath") return "breath_practices";
  return "asana_practices";
}

export default function DayTabRoute() {
  const theme = useTheme();
  const { authUser } = useAuth();
  const { canUseFeature } = useAccess();
  const canPlanDay = canUseFeature("day_planning");
  const { locale: appLocale } = useAppLocale();
  const dayStrings = useMemo(() => getDayStrings(appLocale), [appLocale]);
  const asanaRemotePlayStrings = useMemo(() => {
    const catalogStrings = getPracticeCatalogStrings(appLocale);
    return {
      videoUnavailableTitle: catalogStrings.videoUnavailableTitle,
      videoUnavailableMessage: catalogStrings.videoUnavailableMessage,
      remotePlayErrorTitle: catalogStrings.remotePlayErrorTitle,
      loadCatalogError: catalogStrings.loadCatalogError,
    };
  }, [appLocale]);
  const asanaRemotePlay = useAsanaRemotePlayLauncher(asanaRemotePlayStrings, "day");
  const reportLocale = appLocale;
  const scrollRef = useRef<ScrollView>(null);
  const [courseViewportHeight, setCourseViewportHeight] = useState(0);
  const donutScrollProps = useDonutScrollProps();
  const refreshDonutVisibility = useDonutVisibilityRefresh();
  const [plan, setPlan] = useState<DayPlan | null>(() => {
    const prefetched = peekPrefetchedDayPlan();
    return canPlanDay && prefetched && isDayPlanCurrent(prefetched) ? prefetched : null;
  });
  const [loading, setLoading] = useState(() => {
    const prefetched = peekPrefetchedDayPlan();
    return canPlanDay && !(prefetched && isDayPlanCurrent(prefetched));
  });
  const [error, setError] = useState<string | null>(null);
  const [assistantSession, setAssistantSession] = useState<AssistantSession | null>(null);
  const assistantSessionKeyRef = useRef(0);
  const [catalog, setCatalog] = useState<PracticeCatalog | null>(null);
  const [practiceMenuLevel, setPracticeMenuLevel] = useState<PracticeMenuLevel>("closed");
  const [sectionHelp, setSectionHelp] = useState<"actions" | "yoga" | null>(null);
  const [lockedFeature, setLockedFeature] = useState<FeatureKey | null>(null);

  // Mirrors of state read inside the stable callbacks below. Keeping `refresh`
  // and the focus effect dependency-free prevents a feedback loop where every
  // setPlan() recreated `refresh`, re-ran useFocusEffect, and snapped scroll
  // back to the top — making the page impossible to scroll.
  const planRef = useRef<DayPlan | null>(null);
  planRef.current = plan;
  const assistantSessionRef = useRef<AssistantSession | null>(null);
  assistantSessionRef.current = assistantSession;
  /** Invalidates in-flight save/cancel when the user picks another practice or cancels mid-request. */
  const pendingPracticeMutationSeqRef = useRef(0);
  /** Serialize offer POST/PATCH so rapid picks cannot race on the server. */
  const pendingPracticePersistChainRef = useRef(Promise.resolve());

  const refresh = useCallback(async (options?: { showRefreshing?: boolean; force?: boolean; silent?: boolean }) => {
    if (!canPlanDay) { setLoading(false); return; }
    // Keep the in-dialog experience stable once the day plan is on screen, but never
    // block the initial load (or recovery after a failed load) while the modal is open.
    if (assistantSessionRef.current && !options?.force && planRef.current) return;
    // Silent / already-have-plan: never flip loading → subtle refresh spinner.
    // (Focus used to setPlan(prefetch) then call refresh() before planRef synced,
    // so the spinner showed over already-visible content.)
    const keepQuiet =
      options?.silent === true || (Boolean(planRef.current) && options?.showRefreshing !== true);
    if (!keepQuiet) {
      setLoading(true);
    }
    setError(null);
    try {
      setPlan(await loadDayPlan());
    } catch (loadError) {
      if (planRef.current) {
        console.warn("[Day] Background refresh failed", loadError);
        setError(null);
      } else {
        // Offline / timeout: only then paint persisted cache (never on optimistic focus).
        const persisted =
          authUser?.id
            ? await loadCachedDayPlan({ userId: authUser.id, locale: reportLocale })
            : null;
        if (persisted && isDayPlanCurrent(persisted)) {
          setPlan(persisted);
          setError(null);
        } else {
          setError(
            loadError instanceof Error && loadError.message === "DAY_PLAN_TIMEOUT"
              ? dayStrings.loadDayError
              : loadError instanceof Error
                ? loadError.message
                : dayStrings.loadDayError,
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [authUser?.id, canPlanDay, dayStrings.loadDayError, reportLocale]);

  // Scroll to the top only when the tab actually gains focus (returning from a
  // dialog or a practice), not on every background data refresh.
  useFocusEffect(
    useCallback(() => {
      if (!canPlanDay) { setPlan(null); setLoading(false); return; }
      if (assistantSessionRef.current && planRef.current) return;
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      });
      // Drop wrong-date or post-mutation in-memory plan immediately.
      if (consumeDayPlanStale() || (planRef.current && !isDayPlanCurrent(planRef.current))) {
        planRef.current = null;
        setPlan(null);
        setLoading(true);
      }

      const applyPlan = (next: DayPlan, source: string) => {
        clearPrefetchedDayPlan();
        planRef.current = next;
        setPlan(next);
        setError(null);
        setLoading(false);
        logRuntimeEvent("day:plan_paint", { source, currentLocalDate: next.currentLocalDate });
        void refresh({ silent: true });
      };

      // Prefer peek (not one-shot consume) so a remount can still see the snapshot.
      const prefetched = peekPrefetchedDayPlan();
      if (prefetched && isDayPlanCurrent(prefetched)) {
        applyPlan(prefetched, "prefetch");
        return () => undefined;
      }

      // Same-session memory cache from Home's loadDayPlan() — instant paint if
      // prefetch store was empty but /api/day already completed in-session.
      if (!planRef.current && authUser?.id) {
        const cached = peekCachedDayPlan({ userId: authUser.id, locale: reportLocale });
        if (cached && isDayPlanCurrent(cached)) {
          applyPlan(cached, "memory_cache");
          return () => undefined;
        }
      }

      if (planRef.current) {
        void refresh({ silent: true });
        return () => undefined;
      }

      // Keep spinner only when we truly have nothing to paint yet.
      setLoading(true);
      // Cold Android start: SecureStore often has today's plan while memory is empty.
      // Paint disk (only if current) in parallel with network — no yesterday flash.
      if (authUser?.id) {
        void loadCachedDayPlan({ userId: authUser.id, locale: reportLocale }).then((disk) => {
          if (planRef.current) return;
          if (disk && isDayPlanCurrent(disk)) {
            applyPlan(disk, "disk_cache");
          }
        });
      }
      void refresh();

      // Late Home prefetch: user opened Day while loadDayPlan was still in flight.
      const unsubscribe = subscribePrefetchedDayPlan((latePlan) => {
        if (planRef.current) return;
        if (!isDayPlanCurrent(latePlan)) return;
        applyPlan(latePlan, "late_prefetch");
      });
      return () => {
        unsubscribe();
      };
    }, [authUser?.id, canPlanDay, refresh, reportLocale]),
  );

  useFocusEffect(
    useCallback(() => {
      refreshDonutVisibility();
    }, [refreshDonutVisibility]),
  );

  useEffect(() => {
    if (practiceMenuLevel === "closed" || catalog) return;
    try {
      setCatalog(getPracticeCatalog(reportLocale));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : dayStrings.loadPracticesError);
    }
  }, [catalog, practiceMenuLevel, dayStrings.loadPracticesError, reportLocale]);

  const todaySection = currentDaySection(plan);
  const hasActions = (todaySection?.actions.length ?? 0) > 0;
  const canSummarizeCurrentDay = Boolean(plan?.canSummarizeCurrentDay);
  const activeSphereStats = useMemo(
    () => (todaySection?.sphereStats ?? []).filter((item) => item.value > 0.001),
    [todaySection?.sphereStats],
  );
  const showSubtleRefresh = loading && Boolean(plan);

  const tryLaunchDayPractice = useCallback(
    (practice: PracticeSummary) => {
      const feature = featureKeyForPracticeKind(practice.kind);
      if (!canUseFeature(feature)) {
        setLockedFeature(feature);
        return;
      }
      launchPractice(practice.launch, { launchSource: "day" });
    },
    [canUseFeature],
  );

  const tryRemotePlayDayPractice = useCallback(
    (practice: PracticeSummary) => {
      if (!canUseFeature("asana_practices")) {
        setLockedFeature("asana_practices");
        return;
      }
      asanaRemotePlay.launchOnTv(practice);
    },
    [asanaRemotePlay, canUseFeature],
  );

  const saveOffer = useCallback((practice: PracticeSummary) => {
    const current = planRef.current;
    if (!current) return;
    const localDate = current.currentLocalDate;
    const targeted = practiceForDayTarget(practice, dayTargetChakra(current));
    const seq = ++pendingPracticeMutationSeqRef.current;
    const optimisticId = `optimistic-${seq}`;
    const optimistic = buildPendingPracticeOffer(targeted, optimisticId);
    setPracticeMenuLevel("closed");
    setError(null);
    setPlan((prev) => (prev ? planWithPendingPractice(prev, optimistic) : prev));

    pendingPracticePersistChainRef.current = pendingPracticePersistChainRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          const { id } = await savePendingDayPractice(localDate, targeted);
          if (pendingPracticeMutationSeqRef.current !== seq) {
            // User cancelled/replaced while this POST was queued or in flight.
            if (id) await cancelPendingDayPractice(id).catch(() => undefined);
            return;
          }
          if (!id) return;
          setPlan((prev) => {
            if (!prev?.pendingPractice || prev.pendingPractice.id !== optimisticId) return prev;
            return {
              ...prev,
              pendingPractice: { ...prev.pendingPractice, id },
            };
          });
        } catch (saveError) {
          if (pendingPracticeMutationSeqRef.current !== seq) return;
          setPlan((prev) => {
            if (!prev?.pendingPractice || prev.pendingPractice.id !== optimisticId) return prev;
            return planWithPendingPractice(prev, null);
          });
          setError(saveError instanceof Error ? saveError.message : dayStrings.loadPracticesError);
        }
      });
  }, [dayStrings.loadPracticesError]);

  const cancelPendingPractice = useCallback(() => {
    const current = planRef.current;
    const offer = current?.pendingPractice;
    if (!current || !offer) return;
    const seq = ++pendingPracticeMutationSeqRef.current;
    setError(null);
    setPlan((prev) => (prev ? planWithPendingPractice(prev, null) : prev));

    if (isOptimisticPracticeOfferId(offer.id)) {
      // Queued/in-flight POST is invalidated by seq; its completion cancels the orphaned id.
      return;
    }

    pendingPracticePersistChainRef.current = pendingPracticePersistChainRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          await cancelPendingDayPractice(offer.id);
        } catch (cancelError) {
          if (pendingPracticeMutationSeqRef.current !== seq) return;
          setPlan((prev) => {
            if (!prev || prev.pendingPractice) return prev;
            return planWithPendingPractice(prev, offer);
          });
          setError(cancelError instanceof Error ? cancelError.message : dayStrings.loadPracticesError);
        }
      });
  }, [dayStrings.loadPracticesError]);

  const renameActionOptimistic = useCallback((actionId: string, title: string) => {
    const current = planRef.current;
    if (!current) return;
    const previousTitle =
      current.sections.flatMap((section) => section.actions).find((action) => action.id === actionId)?.title;
    if (previousTitle == null) return;
    setError(null);
    setPlan((prev) => (prev ? planWithRenamedAction(prev, actionId, title) : prev));
    void renameDayAction(actionId, title).catch((renameError) => {
      setPlan((prev) => (prev ? planWithRenamedAction(prev, actionId, previousTitle) : prev));
      setError(renameError instanceof Error ? renameError.message : dayStrings.loadDayError);
    });
  }, [dayStrings.loadDayError]);

  const deleteActionOptimistic = useCallback((actionId: string) => {
    const snapshot = planRef.current;
    if (!snapshot) return;
    setError(null);
    setPlan(planWithoutAction(snapshot, actionId));
    void deleteDayAction(actionId)
      .then(() => refresh({ silent: true }))
      .catch((deleteError) => {
        setPlan(snapshot);
        setError(deleteError instanceof Error ? deleteError.message : dayStrings.loadDayError);
      });
  }, [dayStrings.loadDayError, refresh]);

  const prefetchDayPlan = useCallback(async () => {
    if (!canPlanDay) return;
    try {
      setPlan(await loadDayPlan());
    } catch (loadError) {
      console.warn("[Day] Failed to prefetch day plan", loadError);
    }
  }, [canPlanDay]);

  const handleAssistantMessage = useCallback((message: { meta?: Record<string, unknown> }) => {
    const persistence = message.meta?.planningPersistence as {
      inserted?: unknown[];
      updated?: unknown[];
      summarized?: unknown[];
    } | null | undefined;
    const inserted = Array.isArray(persistence?.inserted) ? persistence.inserted : [];
    const updated = Array.isArray(persistence?.updated) ? persistence.updated : [];
    const summarized = Array.isArray(persistence?.summarized) ? persistence.summarized : [];
    const branches = Array.isArray(message.meta?.branches) ? message.meta.branches : [];
    const isSummarizingFinal =
      message.meta?.turnMode === "final_without_practice" && branches.includes("summarizing");
    if (inserted.length > 0 || updated.length > 0 || summarized.length > 0 || isSummarizingFinal) {
      void prefetchDayPlan();
    }
  }, [prefetchDayPlan]);

  const openAssistant = (mode: AssistantMode) => {
    if (!plan) return;
    assistantSessionKeyRef.current += 1;
    const sessionKey = assistantSessionKeyRef.current;
    if (mode !== "summary") {
      setAssistantSession(buildAssistantSession(plan, mode, null, sessionKey, dayStrings));
      return;
    }
    const summaryTargetLocalDate = plan.summaryTargetLocalDate ?? plan.currentLocalDate;
    const practices = summaryPracticesForAssistant(plan, dayStrings);
    // Yoga-only signal — Communicator owns the single native Health collection.
    const yogaSnapshot = buildSummarizingHealthSnapshot(summaryTargetLocalDate, practices);
    setAssistantSession(buildAssistantSession(plan, mode, yogaSnapshot, sessionKey, dayStrings));
  };

  return (
    <DonutVisibilityProvider>
      <TabScreenLayout>
        <TabScrollView
          ref={scrollRef}
          contentOptions={{ horizontalPadding: 24 }}
          keyboardShouldPersistTaps="handled"
          {...donutScrollProps}
          onLayout={event => setCourseViewportHeight(event.nativeEvent.layout.height)}
        >
        <ScreenHeader
          title={resolveDayTabHeaderTitle(plan, dayStrings)}
          subtitle={plan && plan.mode !== "overdue_summary" && todaySection ? plan.dayRecommendation?.trim() : undefined}
        />

        {loading && !plan ? <ActivityIndicator color={theme.colors.accent} /> : null}
        {error ? (
          <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.danger }]}>
            <AppText variant="dialogBody" tone="danger">{error}</AppText>
            <AppButton label={dayStrings.retryButton} onPress={() => void refresh()} />
          </View>
        ) : null}
        {plan ? (
          <>
            {plan.mode === "overdue_summary" ? (
              <View style={[styles.card, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.surfaceBorder }]}>
                <AppText variant="screenHint" tone="muted">
                  {dayStrings.overdueSummaryHint}
                </AppText>
                <AppButton label={dayStrings.summarizeButton} onPress={() => openAssistant("summary")} />
              </View>
            ) : null}

            {plan.sections.map((section) => (
              <View key={section.localDate} style={styles.sectionGroup}>
                {plan.mode === "overdue_summary" ? (
                  <AppText variant="sectionTitle">{formatDayHeaderDateLabel(section, dayStrings)}</AppText>
                ) : null}
                <View style={[styles.card, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.surfaceBorder }]}>
                  <SurfaceCardTitleRow
                    title={dayStrings.actionsTitle}
                    help={{
                      accessibilityLabel: dayStrings.actionsHelpButtonAccessibilityLabel,
                      onPress: () => setSectionHelp("actions"),
                    }}
                  />
                  {section.actions.length ? (
                    section.actions.map((action) => (
                      <DayActionRow
                        key={action.id}
                        action={action}
                        readonly={plan.mode === "overdue_summary"}
                        onRename={renameActionOptimistic}
                        onDelete={deleteActionOptimistic}
                        strings={dayStrings}
                      />
                    ))
                  ) : (
                    <AppText variant="screenHint" tone="muted">
                      {dayStrings.noActionsHint}
                    </AppText>
                  )}
                  {plan.mode === "current_day" && activeSphereStats.length ? (
                    <>
                      <AppText variant="sectionTitle" style={styles.innerSectionTitle}>{dayStrings.lifeSpheresTitle}</AppText>
                      <DonutChart
                        segments={sphereStatsToDonutSegments(section.sphereStats, reportLocale)}
                        locale={reportLocale}
                        animationKey={section.sphereStats.map((item) => `${item.id}:${item.value}`).join("|")}
                        revealMode="inViewport"
                      />
                      {section.sphereHint ? <AppText variant="screenHint" tone="muted">{section.sphereHint}</AppText> : null}
                    </>
                  ) : null}
                  {plan.mode === "empty_today" || plan.mode === "current_day" ? (
                    <AppButton
                      label={hasActions ? dayStrings.addButton : dayStrings.whatToDoButton}
                      onPress={() => openAssistant(hasActions ? "add" : "plan")}
                    />
                  ) : null}
                </View>

                {plan.mode === "overdue_summary" && section.practices.length === 0 ? null : (
                  <View style={[styles.card, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.surfaceBorder }]}>
                    <SurfaceCardTitleRow
                      title={dayStrings.yogaTitle}
                      help={{
                        accessibilityLabel: dayStrings.yogaHelpButtonAccessibilityLabel,
                        onPress: () => setSectionHelp("yoga"),
                      }}
                    />
                    {section.practices.length ? (
                      <View style={styles.practiceLogList}>
                        {section.practices.map((practice) => {
                          const time = formatPracticeLineTime(practice.startedAt, dayStrings);
                          const duration = formatPracticeDuration(practice.durationSec, dayStrings);
                          return (
                            <AppText key={practice.id} variant="screenHint" tone="muted">
                              {time ? `${time} ` : ""}{practice.title}{duration ? ` (${duration})` : ""}
                            </AppText>
                          );
                        })}
                      </View>
                    ) : (
                      <AppText variant="screenHint" tone="muted">
                        {dayStrings.emptyYogaHint}
                      </AppText>
                    )}

                    {plan.mode !== "overdue_summary" ? (
                      plan.pendingPractice ? (
                        <View style={styles.pendingPractice}>
                          <PracticeCard
                            practice={plan.pendingPractice.practice_summary}
                            onLaunch={tryLaunchDayPractice}
                            onRemotePlay={
                              plan.pendingPractice.practice_summary.kind === "yoga"
                                ? tryRemotePlayDayPractice
                                : undefined
                            }
                            remotePlayDisabled={asanaRemotePlay.busy}
                          />
                          <AppButton
                            label={dayStrings.cancelPracticeButton}
                            variant="secondary"
                            onPress={cancelPendingPractice}
                          />
                        </View>
                      ) : (
                        <>
                          <AppButton label={dayStrings.choosePracticeButton} onPress={() => setPracticeMenuLevel((value) => value === "closed" ? "root" : "closed")} />
                          {practiceMenuLevel !== "closed" ? (
                            <View style={[styles.practicePicker, { borderColor: theme.colors.surfaceBorder, backgroundColor: theme.colors.surface }]}>
                              {!catalog ? <ActivityIndicator color={theme.colors.accent} /> : null}
                              {catalog ? (
                                <>
                                  {practiceMenuLevel === "root" ? (
                                    <>
                                      {catalog.meditation[0] ? <Pressable style={styles.menuItem} onPress={() => void saveOffer(catalog.meditation[0]!)}><AppText variant="dialogBody">{dayStrings.meditationLabel}</AppText></Pressable> : null}
                                      <Pressable style={styles.menuItem} onPress={() => setPracticeMenuLevel("breath")}><AppText variant="dialogBody">{dayStrings.breathLabel}</AppText></Pressable>
                                      <Pressable style={styles.menuItem} onPress={() => setPracticeMenuLevel("yoga")}><AppText variant="dialogBody">{dayStrings.asanasLabel}</AppText></Pressable>
                                    </>
                                  ) : null}
                                  {practiceMenuLevel === "breath" ? (
                                    <>
                                      <Pressable style={styles.menuItem} onPress={() => setPracticeMenuLevel("root")}><AppText variant="dialogBody" tone="muted">{dayStrings.backLabel}</AppText></Pressable>
                                      {catalog.breath.map((practice) => (
                                        <Pressable key={practice.id} style={styles.menuItem} onPress={() => void saveOffer(practice)}><AppText variant="dialogBody">{practice.title}</AppText></Pressable>
                                      ))}
                                    </>
                                  ) : null}
                                  {practiceMenuLevel === "yoga" ? (
                                    <>
                                      <Pressable style={styles.menuItem} onPress={() => setPracticeMenuLevel("root")}><AppText variant="dialogBody" tone="muted">{dayStrings.backLabel}</AppText></Pressable>
                                      {(["20-30", "31-40", "41-50", "50+"] as const).map((bucket) => (
                                        <Pressable
                                          key={bucket}
                                          style={styles.menuItem}
                                          onPress={() => {
                                            const yoga = chooseYogaByBucket(catalog, bucket);
                                            if (yoga) void saveOffer(yoga);
                                          }}
                                        >
                                          <AppText variant="dialogBody">{dayStrings.minutesBucket(bucket)}</AppText>
                                        </Pressable>
                                      ))}
                                    </>
                                  ) : null}
                                </>
                              ) : null}
                            </View>
                          ) : null}
                        </>
                      )
                    ) : null}
                  </View>
                )}
              </View>
            ))}

            {plan.mode === "current_day" && canSummarizeCurrentDay ? (
              <AppButton label={dayStrings.summarizeDayButton} onPress={() => openAssistant("summary")} />
            ) : null}
          </>
        ) : null}
        <DayCourseCards viewportHeight={courseViewportHeight} onScrollToCourse={y=>scrollRef.current?.scrollTo({y,animated:true})} />
      </TabScrollView>

      {showSubtleRefresh ? (
        <View style={styles.subtleRefreshOverlay} pointerEvents="none">
          <ActivityIndicator size="small" color={theme.colors.accent} />
        </View>
      ) : null}

      <AccountGateDialog
        visible={lockedFeature != null}
        feature={lockedFeature ?? "practice_catalog"}
        onClose={() => setLockedFeature(null)}
      />

      <SurfaceHelpModal
        visible={sectionHelp != null}
        title={
          sectionHelp === "yoga"
            ? dayStrings.yogaHelpModalTitle
            : dayStrings.actionsHelpModalTitle
        }
        closeLabel={dayStrings.closeButton}
        onClose={() => setSectionHelp(null)}
        body={
          sectionHelp === "yoga"
            ? dayStrings.yogaHelpBody
            : dayStrings.actionsHelpBody
        }
      />

      <AssistantModal
        visible={assistantSession != null}
        session={assistantSession}
        onAssistantMessage={handleAssistantMessage}
        onPracticeOffered={(practice) => {
          saveOffer(practice);
        }}
        onClose={() => {
          setAssistantSession(null);
          requestAnimationFrame(() => {
            scrollRef.current?.scrollTo({ y: 0, animated: false });
          });
          void refresh({ force: true });
        }}
        onPracticeStarted={() => {
          setAssistantSession(null);
          void prefetchDayPlan();
        }}
        strings={dayStrings}
        appLocale={reportLocale}
      />
    </TabScreenLayout>
    </DonutVisibilityProvider>
  );
}

const styles = StyleSheet.create({
  sectionGroup: {
    gap: 12,
  },
  subtleRefreshOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: SURFACE_CARD.borderRadius,
    borderWidth: SURFACE_CARD.borderWidth,
    gap: SURFACE_CARD.gap,
    padding: SURFACE_CARD.padding,
  },
  actionCard: {
    gap: 3,
    paddingVertical: 1,
  },
  actionMainRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  actionCheck: {
    textAlign: "center",
    width: 22,
  },
  actionTitleBlock: {
    flex: 1,
  },
  actionIcons: {
    alignItems: "center",
    flexDirection: "row",
    gap: 2,
    transform: [{ translateX: 2 }],
  },
  iconButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    paddingVertical: 4,
  },
  actionChevronIcon: {
    height: 13,
    marginTop: 3,
    width: 15,
  },
  actionChevronIconExpanded: {
    transform: [{ rotate: "180deg" }],
  },
  actionGlyphIcon: {
    height: 16,
    width: 16,
  },
  doneIcon: {
    paddingHorizontal: 5,
  },
  actionInput: {
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 15,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  editActions: {
    flexDirection: "row",
    gap: 8,
  },
  smallButton: {
    flex: 1,
  },
  actionRecommendation: {
    paddingRight: 8,
  },
  innerSectionTitle: {
    marginTop: 10,
  },
  practiceLogList: {
    gap: 6,
  },
  pendingPractice: {
    gap: 10,
  },
  practicePicker: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    gap: 2,
    overflow: "hidden",
  },
  menuItem: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  durationBuckets: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  bucketButton: {
    flexGrow: 1,
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    alignItems: "center",
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 10,
    paddingHorizontal: 18,
  },
  modalClose: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
