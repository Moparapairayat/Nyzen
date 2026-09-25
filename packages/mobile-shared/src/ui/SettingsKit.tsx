import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { AppIcon, type AppIconName } from './AppIcon';
import { fonts, radius, spacing } from './theme';
import { useTheme } from '../lib/hooks/useTheme';

type ThemeColors = typeof import('./theme').lightColors;

type PageHeaderProps = {
  title: string;
  onBack?: () => void;
  /** A control on the right; an empty slot keeps the title centred. */
  right?: React.ReactNode;
};

/** Back button, centred title, optional action: the header every inner page uses. */
export function PageHeader({ title, onBack, right }: PageHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          style={styles.headerButton}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={6}
        >
          <AppIcon name="arrowLeft" size={20} color={colors.text} weight="bold" />
        </Pressable>
      ) : (
        <View style={styles.headerSpacer} />
      )}
      <Text style={styles.headerTitle} numberOfLines={1}>
        {title}
      </Text>
      {right ?? <View style={styles.headerSpacer} />}
    </View>
  );
}

/** A round header button, matching the back button. */
export function HeaderIconButton({
  icon,
  label,
  onPress,
  busy,
}: {
  icon: AppIconName;
  label: string;
  onPress: () => void;
  busy?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable
      style={styles.headerButton}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <AppIcon name={icon} size={20} color={colors.text} weight="regular" />
      )}
    </Pressable>
  );
}

type SettingsGroupProps = {
  title?: string;
  /** A line under the card, e.g. what the settings above it do. */
  footer?: string;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** A titled card of rows; dividers go between the rows it holds. */
export function SettingsGroup({ title, footer, children, style }: SettingsGroupProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={style}>
      {title ? <Text style={styles.groupTitle}>{title}</Text> : null}
      <View style={[styles.groupCard, !title && styles.groupCardUntitled]}>
        {rows.map((child, index) => (
          <React.Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {child}
          </React.Fragment>
        ))}
      </View>
      {footer ? <Text style={styles.groupFooter}>{footer}</Text> : null}
    </View>
  );
}

type SettingsRowProps = {
  key?: string;
  icon?: AppIconName;
  title: string;
  subtitle?: string;
  /** Short text shown before the chevron, e.g. the current choice. */
  value?: string;
  onPress?: () => void;
  /** Replaces the chevron, e.g. a badge. */
  right?: React.ReactNode;
  danger?: boolean;
  busy?: boolean;
  /** Turns the row into an on/off setting. */
  toggle?: { value: boolean; onChange: (next: boolean) => void; disabled?: boolean };
};

export function SettingsRow({ icon, title, subtitle, value, onPress, right, danger, busy, toggle }: SettingsRowProps) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const tint = danger ? colors.danger : colors.primary;
  const content = (
    <>
      {icon ? (
        <View
          style={[
            styles.rowIcon,
            { backgroundColor: danger ? (isDark ? 'rgba(248,113,113,0.14)' : '#FDECEC') : colors.primarySoft },
          ]}
        >
          <AppIcon name={icon} size={18} color={tint} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, danger && { color: colors.danger }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : toggle ? (
        <Switch
          value={toggle.value}
          onValueChange={toggle.onChange}
          disabled={toggle.disabled}
          trackColor={{ false: colors.border, true: colors.primaryLight }}
          thumbColor={toggle.value ? colors.primary : '#FFFFFF'}
        />
      ) : (
        (right ?? (onPress ? <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" /> : null))
      )}
    </>
  );

  if (!onPress || toggle) {
    return <View style={styles.row}>{content}</View>;
  }
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {content}
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.s,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.s,
    },
    headerButton: {
      width: 44,
      height: 44,
      borderRadius: radius.max,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    headerSpacer: {
      width: 44,
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center',
      fontSize: 17,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    groupTitle: {
      marginTop: spacing.l,
      marginBottom: spacing.s,
      marginLeft: spacing.xs,
      fontSize: 13,
      fontFamily: fonts.bold,
      color: colors.muted,
    },
    groupCard: {
      paddingHorizontal: spacing.m,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    // Without a title above it, a group still keeps its distance from what comes before.
    groupCardUntitled: {
      marginTop: spacing.l,
    },
    groupFooter: {
      marginTop: spacing.s,
      marginHorizontal: spacing.xs,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    divider: {
      height: 1,
      marginLeft: 38 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    row: {
      minHeight: 62,
      paddingVertical: spacing.s + 2,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
    },
    rowPressed: {
      opacity: 0.7,
    },
    rowIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    rowTitle: {
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowSubtitle: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    rowValue: {
      maxWidth: '40%',
      fontSize: 14,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
  });
