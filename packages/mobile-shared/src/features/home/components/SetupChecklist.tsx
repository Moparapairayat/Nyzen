import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { fonts } from '../../../ui';

export type KycState = 'required' | 'pending' | 'rejected' | 'approved';

type SetupChecklistProps = {
  kyc: KycState;
  kycReason?: string;
  hasMoney: boolean;
  hasCard: boolean;
  onVerify: () => void;
  onAddMoney: () => void;
  onGetCard: () => void;
};

type StepState = 'done' | 'current' | 'review' | 'locked' | 'todo';

type Step = {
  key: 'verify' | 'money' | 'card';
  label: string;
  icon: AppIconName;
  state: StepState;
  onPress: () => void;
};

type Focus = {
  eyebrow: string;
  title: string;
  body: string;
  action: string;
  meta?: string;
  tone: 'mint' | 'amber' | 'coral';
  onPress: () => void;
};

// The night of the log-in and the card itself: this is the account's first page, so it wears the brand.
const NIGHT = ['#021A17', '#03302A', '#06463D'] as const;
const INK = '#EEF5F3';
const SOFT = 'rgba(238,245,243,0.66)';
const MUTED = 'rgba(238,245,243,0.4)';
const MINT = '#6EE7C8';
const AMBER = '#F7C66B';
const CORAL = '#FF9A8A';
const TONE = { mint: MINT, amber: AMBER, coral: CORAL } as const;

/**
 * A new account's first three steps on Home: verify, add money, get a card. It puts the next thing
 * to do up front, big, with one button, and shows the three as a short path beneath. Identity in
 * review doesn't block the rest: the focus moves on to what can be done now. Gone once all are done.
 */
export function SetupChecklist({ kyc, kycReason, hasMoney, hasCard, onVerify, onAddMoney, onGetCard }: SetupChecklistProps) {
  const verified = kyc === 'approved';
  const steps: Step[] = [
    {
      key: 'verify',
      label: kyc === 'pending' ? 'In review' : 'Verify',
      icon: 'shieldCheck',
      state: verified ? 'done' : kyc === 'pending' ? 'review' : 'todo',
      onPress: onVerify,
    },
    { key: 'money', label: 'Add money', icon: 'addMoney', state: hasMoney ? 'done' : 'todo', onPress: onAddMoney },
    { key: 'card', label: 'Card', icon: 'card', state: hasCard ? 'done' : verified ? 'todo' : 'locked', onPress: onGetCard },
  ];

  const doneCount = steps.filter((step) => step.state === 'done').length;
  if (doneCount === steps.length) return null;

  // The next thing that can actually be done now; identity in review only if nothing else is left.
  const next = steps.find((step) => step.state === 'todo') ?? steps.find((step) => step.state === 'review') ?? steps[0];
  next.state = next.state === 'review' ? 'review' : 'current';
  const focus = focusFor(next.key, { kyc, kycReason, step: next.state, number: steps.indexOf(next) + 1 }, { onVerify, onAddMoney, onGetCard });
  const accent = TONE[focus.tone];

  return (
    <LinearGradient colors={NIGHT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
      <Rings />

      <View style={styles.head}>
        <Text style={styles.eyebrow}>{focus.eyebrow}</Text>
        <ProgressRing done={doneCount} total={steps.length} />
      </View>

      <Text style={styles.title}>{focus.title}</Text>
      <Text style={[styles.body, focus.tone === 'coral' && { color: CORAL }]} numberOfLines={3}>
        {focus.body}
      </Text>

      <View style={styles.actionRow}>
        <Pressable
          onPress={focus.onPress}
          style={({ pressed }) => [styles.action, { backgroundColor: accent }, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${focus.action}. ${focus.title}`}
        >
          <Text style={styles.actionText}>{focus.action}</Text>
          <AppIcon name="arrowRight" size={16} color="#021A17" weight="bold" />
        </Pressable>
        {focus.meta ? (
          <View style={styles.meta}>
            <AppIcon name="clock" size={13} color={MUTED} />
            <Text style={styles.metaText}>{focus.meta}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.path}>
        {steps.map((step, index) => (
          <React.Fragment key={step.key}>
            {index > 0 ? <View style={[styles.link, steps[index - 1].state === 'done' && styles.linkDone]} /> : null}
            <StepChip step={step} />
          </React.Fragment>
        ))}
      </View>
    </LinearGradient>
  );
}

function focusFor(
  key: Step['key'],
  context: { kyc: KycState; kycReason?: string; step: StepState; number: number },
  actions: { onVerify: () => void; onAddMoney: () => void; onGetCard: () => void },
): Focus {
  const eyebrow = `Get set up · Step ${context.number} of 3`;
  if (key === 'verify') {
    if (context.kyc === 'pending') {
      return {
        eyebrow: 'Get set up · Almost there',
        title: 'We’re checking your ID',
        body: 'Usually a few minutes. We’ll tell you the moment it’s done, and your card unlocks.',
        action: 'See status',
        tone: 'amber',
        onPress: actions.onVerify,
      };
    }
    if (context.kyc === 'rejected') {
      return {
        eyebrow,
        title: 'Let’s try your ID again',
        body: context.kycReason || 'The last photo didn’t pass. A clear, well-lit photo usually does it.',
        action: 'Try again',
        meta: '2 min',
        tone: 'coral',
        onPress: actions.onVerify,
      };
    }
    return {
      eyebrow,
      title: 'Verify your identity',
      body: 'Your ID and a quick selfie. It unlocks your card and sending money abroad.',
      action: 'Verify now',
      meta: '2 min',
      tone: 'mint',
      onPress: actions.onVerify,
    };
  }
  if (key === 'money') {
    return {
      eyebrow,
      title: 'Add your first money',
      body: 'From a card, a bank or a crypto wallet. Then send, spend or save it.',
      action: 'Add money',
      tone: 'mint',
      onPress: actions.onAddMoney,
    };
  }
  return {
    eyebrow,
    title: 'Get your NyZen card',
    body: 'A virtual Visa or Mastercard for shopping online, ready in minutes.',
    action: 'Get my card',
    tone: 'mint',
    onPress: actions.onGetCard,
  };
}

function StepChip({ step }: { step: Step }) {
  const icon: AppIconName =
    step.state === 'done' ? 'check' : step.state === 'review' ? 'clock' : step.state === 'locked' ? 'lock' : step.icon;
  const color =
    step.state === 'done' || step.state === 'current' ? MINT : step.state === 'review' ? AMBER : MUTED;
  const tappable = step.state !== 'done' && step.state !== 'locked';

  return (
    <Pressable
      onPress={step.onPress}
      disabled={!tappable}
      hitSlop={6}
      style={({ pressed }) => [styles.chip, step.state === 'current' && styles.chipCurrent, pressed && styles.pressedSoft]}
      accessibilityRole="button"
      accessibilityState={{ disabled: !tappable }}
      accessibilityLabel={`${step.label}${step.state === 'done' ? ', done' : step.state === 'locked' ? ', after you are verified' : ''}`}
    >
      <View style={[styles.chipMark, step.state === 'done' && styles.chipMarkDone]}>
        <AppIcon name={icon} size={12} color={step.state === 'done' ? '#021A17' : color} weight="bold" />
      </View>
      <Text style={[styles.chipText, { color: step.state === 'todo' || step.state === 'locked' ? MUTED : INK }]} numberOfLines={1}>
        {step.label}
      </Text>
    </Pressable>
  );
}

/** How far along, as a small ring with the count inside. */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const size = 40;
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const shown = Math.max(0.06, done / total);
  return (
    <View style={styles.ring} accessibilityLabel={`${done} of ${total} done`}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={MINT}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${length * shown} ${length}`}
          fill="none"
        />
      </Svg>
      <Text style={styles.ringText}>
        {done}/{total}
      </Text>
    </View>
  );
}

/** Faint rings off the top-right corner, like the engraving on a banknote. */
function Rings() {
  return (
    <View pointerEvents="none" style={styles.rings}>
      <Svg width={220} height={220}>
        {[40, 62, 84, 106].map((radius, index) => (
          <React.Fragment key={radius}>
            <Circle cx={170} cy={50} r={radius} stroke={MINT} strokeOpacity={0.07 - index * 0.012} strokeWidth={1} fill="none" />
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 20,
    borderRadius: 24,
    padding: 18,
    paddingTop: 16,
    overflow: 'hidden',
  },
  rings: {
    position: 'absolute',
    top: -10,
    right: -30,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 11.5,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: MINT,
  },
  ring: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringText: {
    position: 'absolute',
    fontFamily: fonts.bold,
    fontSize: 11,
    color: INK,
  },
  title: {
    marginTop: 6,
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    color: INK,
  },
  body: {
    marginTop: 6,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: SOFT,
  },
  actionRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  action: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionText: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    color: '#021A17',
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: MUTED,
  },
  path: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.14)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  link: {
    flex: 1,
    height: 1,
    marginHorizontal: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  linkDone: {
    backgroundColor: 'rgba(110,231,200,0.5)',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 10,
    borderRadius: 14,
  },
  chipCurrent: {
    backgroundColor: 'rgba(110,231,200,0.1)',
  },
  chipMark: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  chipMarkDone: {
    backgroundColor: MINT,
  },
  chipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
  pressedSoft: {
    opacity: 0.7,
  },
});
