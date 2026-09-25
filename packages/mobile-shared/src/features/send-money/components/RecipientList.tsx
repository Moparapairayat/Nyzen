import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '../../../ui/AppIcon';
import { UserAvatar, fonts, spacing } from '../../../ui';
import { useTheme } from '../../../lib/hooks/useTheme';
import { type Contact, firstName, flagOf } from '../recipients';

/*
 * The pieces of the recipient picker: a person in the list, a favourite on the top row,
 * and what the list shows while loading or when it's empty.
 */

type ThemeColors = typeof import('../../../ui/theme').lightColors;

function useStyles() {
  const { colors } = useTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

/** A small flag in the corner of an avatar. */
function FlagBadge({ code }: { code?: string | null }) {
  const { styles } = useStyles();
  const flag = flagOf(code);
  if (!flag) return null;
  return (
    <View style={styles.flagBadge}>
      <Text style={styles.flagBadgeText}>{flag}</Text>
    </View>
  );
}

type RecipientRowProps = {
  key?: string;
  contact: Contact;
  /** "Send to" or "Ask", for screen readers. */
  verb: string;
  last: boolean;
  disabled: boolean;
  resolving: boolean;
  favoriteBusy: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
};

/** A person in the list: avatar, name and handle, a star to pin them, and a spinner while we look them up. */
export function RecipientRow({
  contact,
  verb,
  last,
  disabled,
  resolving,
  favoriteBusy,
  onPress,
  onToggleFavorite,
}: RecipientRowProps) {
  const { colors, styles } = useStyles();
  const subtitle = [contact.usernameIdentifier, contact.phone].filter(Boolean).join('  ·  ');
  // Phone contacts aren't NyZen users yet, so there's nothing to pin.
  const canFavorite = contact.source !== 'contact';

  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${verb} ${contact.name}`}
      >
        <View>
          <UserAvatar
            user={{ avatar: contact.avatarUrl ?? undefined }}
            name={contact.name}
            size={46}
            imageSize={46}
            preferInitials
          />
          <FlagBadge code={contact.countryCode} />
        </View>
        <View style={styles.rowText}>
          <View style={styles.nameRow}>
            <Text style={styles.rowName} numberOfLines={1}>
              {contact.name}
            </Text>
            {contact.isVerified ? <AppIcon name="shieldCheck" size={15} color={colors.success} weight="fill" /> : null}
          </View>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {subtitle || 'No identifier'}
          </Text>
        </View>
        {canFavorite ? (
          <Pressable
            style={styles.starButton}
            hitSlop={8}
            disabled={favoriteBusy}
            onPress={(event) => {
              event.stopPropagation?.();
              onToggleFavorite();
            }}
            accessibilityRole="button"
            accessibilityLabel={
              contact.isFavorite ? `Remove ${contact.name} from favorites` : `Add ${contact.name} to favorites`
            }
          >
            {favoriteBusy ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <AppIcon
                name="star"
                size={20}
                color={contact.isFavorite ? colors.accent : colors.muted}
                weight={contact.isFavorite ? 'fill' : 'regular'}
              />
            )}
          </Pressable>
        ) : null}
        <View style={styles.rowEnd}>
          {resolving ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <AppIcon name="chevronRight" size={16} color={colors.muted} weight="bold" />
          )}
        </View>
      </Pressable>
      {last ? null : <View style={styles.divider} />}
    </>
  );
}

/** Three grey rows while the list loads. */
export function RecipientSkeleton() {
  const { styles } = useStyles();
  return (
    <>
      {[0, 1, 2].map((item) => (
        <React.Fragment key={item}>
          <View style={styles.row}>
            <View style={styles.skeletonAvatar} />
            <View style={styles.rowText}>
              <View style={[styles.skeletonBar, { width: '55%' }]} />
              <View style={[styles.skeletonBar, styles.skeletonBarThin, { width: '35%' }]} />
            </View>
          </View>
          {item < 2 ? <View style={styles.divider} /> : null}
        </React.Fragment>
      ))}
    </>
  );
}

export function RecipientEmpty({ icon, title, body }: { icon: AppIconName; title: string; body: string }) {
  const { colors, styles } = useStyles();
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <AppIcon name={icon} size={24} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
    </View>
  );
}

type FavoriteBubbleProps = {
  key?: string;
  contact: Contact;
  verb: string;
  disabled: boolean;
  resolving: boolean;
  onPress: () => void;
};

/** A pinned person on the top row: a big avatar and their first name. */
export function FavoriteBubble({ contact, verb, disabled, resolving, onPress }: FavoriteBubbleProps) {
  const { colors, styles } = useStyles();
  return (
    <Pressable
      style={styles.quickItem}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${verb} ${contact.name}`}
    >
      <View>
        <UserAvatar
          user={{ avatar: contact.avatarUrl ?? undefined }}
          name={contact.name}
          size={56}
          imageSize={56}
          preferInitials
        />
        {resolving ? (
          <View style={styles.quickBusy}>
            <ActivityIndicator size="small" color={colors.white} />
          </View>
        ) : null}
        <FlagBadge code={contact.countryCode} />
      </View>
      <Text style={styles.quickName} numberOfLines={1}>
        {firstName(contact.name)}
      </Text>
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s + 4,
      paddingHorizontal: spacing.s + 6,
      paddingVertical: spacing.s + 4,
    },
    rowPressed: {
      opacity: 0.7,
    },
    flagBadge: {
      position: 'absolute',
      right: -3,
      bottom: -2,
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.surface,
    },
    flagBadgeText: {
      fontSize: 12,
      lineHeight: 15,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    rowName: {
      flexShrink: 1,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    rowMeta: {
      marginTop: 2,
      fontSize: 13,
      fontFamily: fonts.regular,
      color: colors.muted,
    },
    starButton: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    rowEnd: {
      width: 20,
      alignItems: 'center',
    },
    divider: {
      height: 1,
      marginLeft: spacing.s + 6 + 46 + spacing.s + 4,
      backgroundColor: colors.borderLight,
    },
    skeletonAvatar: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonBar: {
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.surfaceAlt,
    },
    skeletonBarThin: {
      marginTop: 8,
      height: 10,
    },
    empty: {
      alignItems: 'center',
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.l,
    },
    emptyIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: {
      marginTop: spacing.s + 4,
      fontSize: 15,
      fontFamily: fonts.bold,
      color: colors.text,
    },
    emptyBody: {
      marginTop: 4,
      fontSize: 13,
      lineHeight: 18,
      fontFamily: fonts.regular,
      color: colors.muted,
      textAlign: 'center',
    },
    quickItem: {
      width: 60,
      alignItems: 'center',
    },
    quickBusy: {
      ...StyleSheet.absoluteFillObject,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    quickName: {
      marginTop: 6,
      maxWidth: 60,
      fontSize: 12,
      fontFamily: fonts.bold,
      color: colors.text,
    },
  });
