import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '../../../ui/AppIcon';
import { ActionButton, fonts, radius, spacing } from '../../../ui';
import { haptics } from '../../../lib/device/haptics';
import { useTheme } from '../../../lib/hooks/useTheme';
import { PURPOSES, VOLUMES } from '../accountDetailsState';

function useStyles() {
  const { colors } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

type Pricing = { setup_fee: number; monthly_fee: number } | null;

type AccountRequestSheetProps = {
  code: string;
  /** 0 is closed; 1 asks what it's for, 2 checks the name and address. */
  step: 0 | 1 | 2;
  onStep: (step: 0 | 1 | 2) => void;
  purpose: string;
  onPurpose: (value: string) => void;
  volume: string;
  onVolume: (value: string) => void;
  holder: { name: string; address: string };
  pricing: Pricing;
  money: (value: number) => string;
  confirmed: boolean;
  onConfirmed: () => void;
  requesting: boolean;
  onSubmit: () => void;
  onEditProfile: () => void;
};

/** Asking for account details in two short steps: what it's for, then whose name it's in. */
export function AccountRequestSheet(props: AccountRequestSheetProps) {
  const { colors, styles } = useStyles();
  const insets = useSafeAreaInsets();
  const { step, pricing, money, holder } = props;
  const close = () => (props.requesting ? undefined : props.onStep(0));
  const hasFees = Boolean(pricing && (pricing.setup_fee > 0 || pricing.monthly_fee > 0));

  const choice = (on: boolean, label: string, onPress: () => void, wide?: boolean, icon?: React.ReactNode) => (
    <Pressable
      key={label}
      style={[wide ? styles.volume : styles.purpose, on && styles.purposeOn]}
      onPress={() => {
        haptics.select();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
    >
      {icon}
      <Text style={[styles.purposeText, on && styles.purposeTextOn]}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={step !== 0} transparent animationType="slide" statusBarTranslucent onRequestClose={close}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.m }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetSteps}>
            <View style={[styles.sheetStepBar, styles.sheetStepBarOn]} />
            <View style={[styles.sheetStepBar, step === 2 && styles.sheetStepBarOn]} />
          </View>
          <Text style={styles.sheetEyebrow}>Step {step} of 2</Text>

          {step === 1 ? (
            <>
              <Text style={styles.sheetTitle}>What will you use it for?</Text>
              <View style={styles.purposeGrid}>
                {PURPOSES.map((item) =>
                  choice(
                    props.purpose === item.key,
                    item.label,
                    () => props.onPurpose(item.key),
                    false,
                    <AppIcon
                      name={item.icon}
                      size={20}
                      color={props.purpose === item.key ? colors.primary : colors.muted}
                    />,
                  ),
                )}
              </View>
              <Text style={styles.sheetLabel}>How much do you expect to receive each month?</Text>
              <View style={styles.volumeRow}>
                {VOLUMES.map((item) =>
                  choice(props.volume === item.key, item.label, () => props.onVolume(item.key), true),
                )}
              </View>
              <View style={styles.sheetAction}>
                <ActionButton
                  label="Continue"
                  disabled={!props.purpose || !props.volume}
                  onPress={() => props.onStep(2)}
                />
              </View>
            </>
          ) : (
            <>
              <Text style={styles.sheetTitle}>Check your details</Text>
              <Text style={styles.sheetBody}>Your {props.code} account will be opened in this name.</Text>
              <View style={styles.reviewCard}>
                <View style={styles.reviewRow}>
                  <Text style={styles.rowLabel}>Account holder</Text>
                  <Text style={styles.reviewValue}>{holder.name || 'Not set'}</Text>
                </View>
                <View style={[styles.reviewRow, styles.rowDivider]}>
                  <Text style={styles.rowLabel}>Address</Text>
                  <Text style={[styles.reviewValue, !holder.address && styles.reviewMissing]}>
                    {holder.address || 'Add your address to continue'}
                  </Text>
                </View>
                <View style={[styles.reviewRow, styles.rowDivider]}>
                  <Text style={styles.rowLabel}>Used for</Text>
                  <Text style={styles.reviewValue}>
                    {PURPOSES.find((item) => item.key === props.purpose)?.label} ·{' '}
                    {VOLUMES.find((item) => item.key === props.volume)?.label} a month
                  </Text>
                </View>
                {pricing ? (
                  <View style={[styles.reviewRow, styles.rowDivider]}>
                    <Text style={styles.rowLabel}>Fees</Text>
                    <Text style={styles.reviewValue}>
                      {pricing.setup_fee > 0 ? `${money(pricing.setup_fee)} now` : 'Free to open'}
                      {pricing.monthly_fee > 0 ? ` · ${money(pricing.monthly_fee)} a month` : ''}
                    </Text>
                    {pricing.setup_fee > 0 ? (
                      <Text style={styles.feeHint}>Taken from your {props.code} balance when the account opens.</Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
              <Pressable onPress={props.onEditProfile} hitSlop={8} accessibilityRole="button">
                <Text style={styles.editLink}>Something wrong? Edit profile</Text>
              </Pressable>
              <Pressable
                style={styles.confirm}
                onPress={() => {
                  haptics.select();
                  props.onConfirmed();
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: props.confirmed }}
              >
                <View style={[styles.checkbox, props.confirmed && styles.checkboxOn]}>
                  {props.confirmed ? <AppIcon name="check" size={13} color="#FFFFFF" weight="bold" /> : null}
                </View>
                <Text style={styles.confirmText}>
                  I confirm these details are correct and belong to me{hasFees ? ', and I agree to the fees' : ''}.
                </Text>
              </Pressable>
              <View style={styles.sheetButtons}>
                <Pressable
                  style={styles.backButton}
                  onPress={() => props.onStep(1)}
                  disabled={props.requesting}
                  accessibilityRole="button"
                >
                  <Text style={styles.secondaryText}>Back</Text>
                </Pressable>
                <View style={styles.rowText}>
                  <ActionButton
                    label={
                      pricing && pricing.setup_fee > 0 ? `Open account · ${money(pricing.setup_fee)}` : 'Open account'
                    }
                    loading={props.requesting}
                    disabled={!props.confirmed || !holder.name || !holder.address}
                    onPress={props.onSubmit}
                  />
                </View>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

type ThemeColors = typeof import('../../../ui/theme').lightColors;

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    rowDivider: {
      borderTopWidth: 1,
      borderTopColor: colors.borderLight,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    secondaryText: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    feeHint: {
      marginTop: 3,
      fontSize: 12,
      fontFamily: fonts.regular,
      color: colors.muted,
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
    sheetSteps: {
      flexDirection: 'row',
      gap: 6,
    },
    sheetStepBar: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderLight,
    },
    sheetStepBarOn: {
      backgroundColor: colors.primary,
    },
    sheetEyebrow: {
      marginTop: spacing.m,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    sheetTitle: {
      marginTop: 2,
      fontSize: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetBody: {
      marginTop: spacing.xs,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    sheetLabel: {
      marginTop: spacing.l,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    sheetAction: {
      marginTop: spacing.l,
    },
    purposeGrid: {
      marginTop: spacing.m,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.s,
    },
    purpose: {
      width: '48.5%',
      flexGrow: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 6,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.background,
    },
    purposeOn: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    purposeText: {
      fontSize: 14,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    purposeTextOn: {
      color: colors.primary,
    },
    volumeRow: {
      marginTop: spacing.s + 2,
      flexDirection: 'row',
      gap: spacing.s,
    },
    volume: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: spacing.s + 4,
      borderRadius: radius.l,
      borderWidth: 1.5,
      borderColor: colors.borderLight,
      backgroundColor: colors.background,
    },
    reviewCard: {
      marginTop: spacing.m,
      paddingHorizontal: spacing.m,
      borderRadius: radius.l,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    reviewRow: {
      paddingVertical: spacing.s + 4,
    },
    reviewValue: {
      marginTop: 2,
      fontSize: 14,
      lineHeight: 20,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    reviewMissing: {
      color: colors.danger,
    },
    editLink: {
      marginTop: spacing.s + 2,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.primary,
    },
    confirm: {
      marginTop: spacing.m,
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
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    confirmText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.text,
    },
    sheetButtons: {
      marginTop: spacing.l,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    backButton: {
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s + 4,
    },
  });
