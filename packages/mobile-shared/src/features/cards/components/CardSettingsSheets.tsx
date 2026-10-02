import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { CardFace } from '../../../ui/CardFace';
import { ActionButton, fonts, radius, spacing } from '../../../ui';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import { DAILY_CAPS, MONTHLY_CAPS, NAME_LIMIT, type LostStep, type ProfileCheck } from '../cardSettings';
import { cardDesigns, type CardPreviewTheme } from './cardTheme';

/*
 * The sheets of the card settings screen: name, design, spending caps, the limit upgrade,
 * a lost card, and cancelling it.
 */

function useStyles() {
  const { colors, isDark } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors, isDark), [colors, isDark]) };
}

/** The sheet frame; while something is saving it can't be closed. */
export function CardSheet({
  visible,
  locked,
  onClose,
  children,
}: {
  visible: boolean;
  locked: boolean;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const { styles } = useStyles();
  const insets = useSafeAreaInsets();
  const close = () => (locked ? undefined : onClose());
  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
          <View style={styles.sheetHandle} />
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function RenameSheet({
  draft,
  onDraft,
  current,
  onSave,
}: {
  draft: string;
  onDraft: (value: string) => void;
  current: string;
  onSave: (name: string) => void;
}) {
  const { colors, styles } = useStyles();
  return (
    <>
      <Text style={styles.sheetTitle}>Card name</Text>
      <Text style={styles.sheetBody}>Only you see this name, to tell your cards apart.</Text>
      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={onDraft}
        maxLength={NAME_LIMIT}
        autoFocus
        placeholder="e.g. Subscriptions"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Card name"
      />
      <Text style={styles.counter}>
        {draft.length}/{NAME_LIMIT}
      </Text>
      <ActionButton
        label="Save"
        disabled={!draft.trim() || draft.trim() === current}
        onPress={() => onSave(draft.trim())}
      />
    </>
  );
}

export function DesignSheet({
  current,
  onPick,
}: {
  current: CardPreviewTheme;
  onPick: (design: (typeof cardDesigns)[number]) => void;
}) {
  const { styles } = useStyles();
  const { width } = useWindowDimensions();
  // Three to a row, inside the sheet's padding.
  const tileWidth = (Math.min(width, 480) - spacing.m * 2 - 8 - spacing.s * 2) / 3;
  return (
    <>
      <Text style={styles.sheetTitle}>Design</Text>
      <Text style={styles.sheetBody}>How the card looks in the app. The card number stays the same.</Text>
      <View style={styles.designs}>
        {cardDesigns.map((design) => {
          const on = current === design.id;
          return (
            <Pressable
              key={design.id}
              style={styles.design}
              onPress={() => onPick(design)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <View style={[styles.designFrame, on && styles.designFrameOn]}>
                <CardFace width={tileWidth} height={Math.round(tileWidth * 0.63)} face={design.face} compact />
              </View>
              <Text style={[styles.designLabel, on && styles.designLabelOn]}>{design.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

export function CapsSheet({
  daily,
  monthly,
  freezeOnCap,
  onDaily,
  onMonthly,
  onFreezeOnCap,
  money,
  onSave,
}: {
  daily: number | null;
  monthly: number | null;
  freezeOnCap: boolean;
  onDaily: (value: number | null) => void;
  onMonthly: (value: number | null) => void;
  onFreezeOnCap: (value: boolean) => void;
  money: (value: number) => string;
  onSave: () => void;
}) {
  const { colors, styles } = useStyles();
  const rows = [
    { label: 'Each day', caps: DAILY_CAPS, value: daily, set: onDaily },
    { label: 'Each month', caps: MONTHLY_CAPS, value: monthly, set: onMonthly },
  ];
  return (
    <>
      <Text style={styles.sheetTitle}>Spending caps</Text>
      <Text style={styles.sheetBody}>
        Set your own ceiling and we’ll tell you the moment your spending passes it. The card partner can’t hold a
        payment at your cap, so turn on the freeze below to stop the card there.
      </Text>
      {rows.map((row) => (
        <View key={row.label}>
          <Text style={styles.capLabel}>{row.label}</Text>
          <View style={styles.caps}>
            {row.caps.map((cap) => {
              const on = row.value === cap;
              return (
                <Pressable
                  key={String(cap)}
                  style={[styles.cap, on && styles.capOn]}
                  onPress={() => {
                    haptics.select();
                    row.set(cap);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.capText, on && styles.capTextOn]}>
                    {cap === null ? 'No cap' : money(cap).replace(/\.00$/, '')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <Pressable
        style={styles.freezeRow}
        onPress={() => onFreezeOnCap(!freezeOnCap)}
        accessibilityRole="switch"
        accessibilityState={{ checked: freezeOnCap }}
      >
        <View style={styles.freezeText}>
          <Text style={styles.freezeTitle}>Freeze the card when I pass a cap</Text>
          <Text style={styles.freezeBody}>Payments after that are declined until you unfreeze it.</Text>
        </View>
        <Switch
          value={freezeOnCap}
          onValueChange={onFreezeOnCap}
          trackColor={{ true: colors.primary, false: colors.borderLight }}
          thumbColor="#FFFFFF"
        />
      </Pressable>
      <View style={styles.sheetAction}>
        <ActionButton label="Save caps" onPress={onSave} />
      </View>
    </>
  );
}

export function UpgradeSheet({
  standard,
  upgraded,
  lastFailure,
  checks,
  onFix,
  onContinue,
}: {
  /** What each tier allows, e.g. "Spend up to $5,000". */
  standard: string;
  upgraded: string;
  lastFailure?: string;
  checks: ProfileCheck[];
  /** Sends the person to fix what's missing: their profile, or ID verification. */
  onFix: (where: 'profile' | 'kyc') => void;
  onContinue: () => void;
}) {
  const { colors, styles } = useStyles();
  const missing = checks.filter((check) => !check.ok);
  return (
    <>
      <Text style={styles.sheetTitle}>Raise your card limit</Text>
      <Text style={styles.sheetBody}>
        The card provider checks your details once, then moves this card to a higher limit.
      </Text>
      <View style={styles.tiers}>
        <View style={styles.tier}>
          <Text style={styles.tierName}>Standard</Text>
          <Text style={styles.tierBody}>{standard || 'Everyday limit'}</Text>
        </View>
        <AppIcon name="arrowRight" size={16} color={colors.muted} weight="bold" />
        <View style={[styles.tier, styles.tierUp]}>
          <View style={styles.nameRow}>
            <AppIcon name="lightning" size={13} color={colors.primary} weight="fill" />
            <Text style={[styles.tierName, { color: colors.primary }]}>Upgraded</Text>
          </View>
          <Text style={styles.tierBody}>{upgraded || 'Spend more and hold a bigger balance'}</Text>
        </View>
      </View>
      {lastFailure ? (
        <View style={[styles.banner, styles.bannerBad, styles.sheetBanner]}>
          <AppIcon name="alertCircle" size={16} color={colors.danger} weight="fill" />
          <Text style={styles.bannerText}>Last time: {lastFailure}</Text>
        </View>
      ) : null}
      <Text style={styles.capLabel}>We'll share these with the card provider</Text>
      <View style={styles.checks}>
        {checks.map((check) => (
          <View key={check.key} style={styles.check}>
            <AppIcon
              name={check.ok ? 'checkCircle' : 'closeCircle'}
              size={18}
              color={check.ok ? colors.success : colors.danger}
              weight="fill"
            />
            <Text style={styles.checkLabel}>{check.label}</Text>
            <Text style={[styles.checkValue, !check.ok && styles.checkMissing]} numberOfLines={1}>
              {check.ok ? check.value : 'Missing'}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.sheetAction}>
        {missing.length ? (
          <ActionButton
            label={
              missing.some((check) => check.fix === 'kyc') && missing.length === 1
                ? 'Verify your identity'
                : 'Complete your profile'
            }
            onPress={() => onFix(missing.every((check) => check.fix === 'kyc') ? 'kyc' : 'profile')}
          />
        ) : (
          <ActionButton label="Continue" onPress={onContinue} />
        )}
      </View>
      {missing.length ? (
        <Text style={[styles.muted, styles.centerText]}>
          {missing.length === 1 ? '1 detail is' : `${missing.length} details are`} missing. The provider turns requests
          down without them.
        </Text>
      ) : null}
    </>
  );
}

export function LostCardSheet({
  steps,
  busy,
  onStep,
  onReport,
}: {
  steps: LostStep[];
  busy: string | null;
  onStep: (step: LostStep['key']) => void;
  onReport: () => void;
}) {
  const { colors, styles } = useStyles();
  const next = steps.find((step) => !step.done)?.key;
  const action: Record<LostStep['key'], string> = { freeze: 'Freeze', move: 'Move', cancel: 'Cancel', new: 'Start' };
  return (
    <>
      <Text style={styles.sheetTitle}>Lost or compromised card</Text>
      <Text style={styles.sheetBody}>Work through these in order. It only takes a minute.</Text>
      {steps.map((step, index) => {
        const current = step.key === next;
        return (
          <View key={step.key} style={styles.lostRow}>
            <View style={[styles.lostDot, step.done && styles.lostDotDone, current && styles.lostDotNow]}>
              {step.done ? (
                <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" />
              ) : (
                <Text style={[styles.lostNumber, current && styles.lostNumberNow]}>{index + 1}</Text>
              )}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.lostTitle, step.done && styles.lostTitleDone]}>{step.title}</Text>
              <Text style={styles.muted}>{step.body}</Text>
            </View>
            {current ? (
              <Pressable
                style={[styles.lostButton, step.key === 'cancel' && styles.lostButtonDanger]}
                disabled={busy !== null}
                onPress={() => onStep(step.key)}
                accessibilityRole="button"
              >
                {busy === 'freeze' || busy === 'cancel' ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.lostButtonText}>{action[step.key]}</Text>
                )}
              </Pressable>
            ) : null}
          </View>
        );
      })}
      <Pressable style={styles.help} onPress={onReport} accessibilityRole="button">
        <AppIcon name="headset" size={15} color={colors.primary} />
        <Text style={styles.link}>See a payment you don't recognise? Tell us</Text>
      </Pressable>
    </>
  );
}

type CancelCardSheetProps = {
  last4: string;
  canceled: boolean;
  /** Money still on the card, formatted, when there is any. */
  balance?: string;
  understood: boolean;
  onUnderstood: () => void;
  cancelling: boolean;
  onCancel: () => void;
  onMoveBalance: () => void;
  onFreezeInstead: () => void;
  onNewCard: () => void;
  onBackToCards: () => void;
};

/** Cancelling for good: move the money off first, confirm, and then what next. */
export function CancelCardSheet(props: CancelCardSheetProps) {
  const { styles } = useStyles();
  if (props.canceled) {
    return (
      <View style={styles.doneWrap}>
        <View style={styles.doneIcon}>
          <AppIcon name="check" size={30} color="#FFFFFF" weight="bold" />
        </View>
        <Text style={styles.sheetTitle}>Card canceled</Text>
        <Text style={[styles.sheetBody, styles.centerText]}>
          The card ending {props.last4} no longer works. Subscriptions on it will fail from now on.
        </Text>
        <View style={styles.sheetAction}>
          <ActionButton label="Get a new card" onPress={props.onNewCard} />
        </View>
        <Pressable style={styles.secondary} onPress={props.onBackToCards} accessibilityRole="button">
          <Text style={styles.link}>Back to cards</Text>
        </Pressable>
      </View>
    );
  }
  if (props.balance) {
    return (
      <>
        <Text style={styles.sheetTitle}>Move your money first</Text>
        <Text style={styles.sheetBody}>
          This card still holds {props.balance}. Move it to your wallet, then come back to cancel the card.
        </Text>
        <View style={styles.sheetAction}>
          <ActionButton label={`Move ${props.balance} to wallet`} onPress={props.onMoveBalance} />
        </View>
      </>
    );
  }
  return (
    <>
      <Text style={styles.sheetTitle}>Cancel this card?</Text>
      <Text style={styles.sheetBody}>
        The card ending {props.last4} will stop working for good. Subscriptions and saved payments on it will fail. This
        can't be undone.
      </Text>
      <Pressable
        style={styles.confirm}
        onPress={() => {
          haptics.select();
          props.onUnderstood();
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: props.understood }}
      >
        <View style={[styles.checkbox, props.understood && styles.checkboxOn]}>
          {props.understood ? <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" /> : null}
        </View>
        <Text style={styles.confirmText}>I understand this card can't be used again.</Text>
      </Pressable>
      <View style={styles.sheetAction}>
        <ActionButton
          label="Cancel card"
          tone="danger"
          loading={props.cancelling}
          disabled={!props.understood}
          onPress={props.onCancel}
        />
      </View>
      <Pressable style={styles.secondary} onPress={props.onFreezeInstead} accessibilityRole="button">
        <Text style={styles.link}>Just freeze it for now</Text>
      </Pressable>
    </>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    flex: {
      flex: 1,
    },
    centerText: {
      textAlign: 'center',
    },
    muted: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    link: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    tiers: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    tier: {
      flex: 1,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    tierUp: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    tierName: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    tierBody: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 16,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetBanner: {
      marginTop: spacing.m,
    },
    checks: {
      paddingHorizontal: spacing.s + 4,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: 9,
    },
    checkLabel: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    checkValue: {
      flex: 1,
      textAlign: 'right',
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    checkMissing: {
      color: colors.danger,
      fontFamily: fonts.bold,
    },
    banner: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      padding: spacing.s + 4,
      borderRadius: radius.m,
      backgroundColor: isDark ? 'rgba(52,211,153,0.12)' : '#E3F4E8',
    },
    bannerBad: {
      backgroundColor: isDark ? 'rgba(248,113,113,0.12)' : '#FDECEC',
    },
    bannerText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    modalRoot: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    sheet: {
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.m + 4,
      paddingTop: spacing.s + 2,
    },
    sheetHandle: {
      alignSelf: 'center',
      width: 44,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      marginBottom: spacing.m,
    },
    sheetTitle: {
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      marginBottom: spacing.m,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetAction: {
      marginTop: spacing.m,
      alignSelf: 'stretch',
    },
    secondary: {
      alignSelf: 'center',
      paddingVertical: spacing.s + 4,
    },
    input: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      backgroundColor: isDark ? colors.surfaceAlt : colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
      fontSize: 16,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    counter: {
      marginTop: 4,
      marginBottom: spacing.m,
      alignSelf: 'flex-end',
      fontSize: 11,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    designs: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    design: {
      alignItems: 'center',
    },
    designFrame: {
      padding: 3,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    designFrameOn: {
      borderColor: colors.primary,
    },
    designLabel: {
      marginTop: 4,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    designLabelOn: {
      color: colors.primary,
    },
    freezeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginTop: spacing.m,
      padding: spacing.s + 4,
      borderRadius: radius.l,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    freezeText: { flex: 1 },
    freezeTitle: { fontSize: 14, fontFamily: fonts.bold, color: colors.text },
    freezeBody: { marginTop: 2, fontSize: 12.5, lineHeight: 17, fontFamily: fonts.regular, color: colors.muted },
    capLabel: {
      marginTop: spacing.s,
      marginBottom: spacing.s,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    caps: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    cap: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.max,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
    },
    capOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    capText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    capTextOn: {
      color: colors.primary,
    },
    lostRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingVertical: spacing.s + 2,
    },
    lostDot: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    lostDotDone: {
      borderColor: colors.success,
      backgroundColor: colors.success,
    },
    lostDotNow: {
      borderColor: colors.primary,
    },
    lostNumber: {
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    lostNumberNow: {
      color: colors.primary,
    },
    lostTitle: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    lostTitleDone: {
      color: colors.muted,
      textDecorationLine: 'line-through',
    },
    lostButton: {
      minWidth: 70,
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: radius.max,
      backgroundColor: colors.primary,
    },
    lostButtonDanger: {
      backgroundColor: colors.danger,
    },
    lostButtonText: {
      fontSize: 13,
      fontFamily: fonts.bold,
      color: '#FFFFFF',
    },
    help: {
      marginTop: spacing.m,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: spacing.s,
    },
    confirm: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 2,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.border,
    },
    checkboxOn: {
      borderColor: colors.danger,
      backgroundColor: colors.danger,
    },
    confirmText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    doneWrap: {
      alignItems: 'center',
    },
    doneIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      marginBottom: spacing.m,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.success,
    },
  });
