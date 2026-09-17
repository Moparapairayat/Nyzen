import React, { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Button, Card, TopBar, fonts, spacing } from '../../../components/ui';
import { KycStepHeader } from './KycStepHeader';
import { useTheme } from '../../../hooks/useTheme';
import { userImages } from '../../../media/userImages';

const documentTypes = [
  { key: 'National ID', icon: 'card-outline' as const, note: 'Front and back capture required' },
  { key: 'Passport', icon: 'book-outline' as const, note: 'Front page capture only' },
  { key: 'Driving License', icon: 'car-outline' as const, note: 'Front and back capture required' },
];

export function KycDocumentScreen() {
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [docType, setDocType] = useState(documentTypes[0].key);
  const handleBack = () => {
    if (navigation.canGoBack()) {
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }
    navigation.navigate('OnboardScreen');
  };

  return (
    <SafeAreaView style={styles.safe}>
      <TopBar title="KYC Verification" subtitle="Step 2 of 2" onBack={handleBack} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <KycStepHeader
          step={2}
          total={2}
          title="Document Selection"
          subtitle="Choose document type and continue verification."
        />

        <Card style={styles.brandCard}>
          <View style={styles.brandRow}>
            <View style={styles.logoWrap}>
              <Image source={userImages.logoIcon} style={styles.logo} resizeMode="contain" />
            </View>
            <View style={styles.brandTextWrap}>
              <Text style={styles.brandTitle}>Nyzen KYC Gateway</Text>
              <Text style={styles.brandSubtitle}>
                Continue to secure identity verification for your account.
              </Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text style={styles.sectionTitle}>Select Document Type</Text>
          <View style={styles.optionsWrap}>
            {documentTypes.map((item) => {
              const selected = docType === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={[styles.docOption, selected ? styles.docOptionSelected : null]}
                  onPress={() => setDocType(item.key)}
                >
                  <View style={[styles.docIconWrap, selected ? styles.docIconWrapSelected : null]}>
                    <Ionicons name={item.icon} size={18} color={selected ? colors.primary : colors.body} />
                  </View>
                  <View style={styles.docTextWrap}>
                    <Text style={styles.docTitle}>{item.key}</Text>
                    <Text style={styles.docNote}>{item.note}</Text>
                  </View>
                  {selected ? <Ionicons name="checkmark-circle" size={20} color={colors.success} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card style={styles.instructionsCard}>
          <Text style={styles.sectionTitle}>Before You Start</Text>
          <View style={styles.instructionRow}>
            <Ionicons name="sunny-outline" size={16} color={colors.primary} />
            <Text style={styles.instructionText}>Use good lighting and avoid reflections on your document.</Text>
          </View>
          <View style={styles.instructionRow}>
            <Ionicons name="scan-outline" size={16} color={colors.primary} />
            <Text style={styles.instructionText}>Keep all corners of the document visible inside the frame.</Text>
          </View>
          <View style={styles.instructionRow}>
            <Ionicons name="person-circle-outline" size={16} color={colors.primary} />
            <Text style={styles.instructionText}>For selfie/liveness, keep your face centered and uncovered.</Text>
          </View>
        </Card>

        <Button
          label="Start Verification"
          onPress={() =>
            navigation.navigate('KycDiditSessionScreen', {
              docType,
              frontendOnly: true,
            })
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: spacing.m,
      paddingBottom: spacing.xxl,
      gap: spacing.s,
    },
    brandCard: {
      backgroundColor: isDark ? colors.surface : colors.card,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
    },
    logoWrap: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: isDark ? colors.surfaceAlt : colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
    },
    logo: {
      width: 30,
      height: 30,
    },
    brandTextWrap: {
      flex: 1,
    },
    brandTitle: {
      fontFamily: fonts.bold,
      fontSize: 15,
      lineHeight: 20,
      color: colors.text,
    },
    brandSubtitle: {
      marginTop: spacing.xs,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
    sectionTitle: {
      fontFamily: fonts.bold,
      fontSize: 14,
      lineHeight: 19,
      color: colors.text,
      marginBottom: spacing.s,
    },
    optionsWrap: {
      gap: spacing.s,
    },
    docOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      borderWidth: 1,
      borderColor: isDark ? colors.border : colors.borderLight,
      borderRadius: 14,
      padding: spacing.s,
      backgroundColor: isDark ? colors.surfaceAlt : colors.surfaceAlt,
    },
    docOptionSelected: {
      borderColor: colors.primary,
      backgroundColor: isDark ? colors.primarySoft : 'rgba(22,163,74,0.08)',
    },
    docIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: isDark ? colors.surface : colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    docIconWrapSelected: {
      backgroundColor: isDark ? 'rgba(34,197,94,0.2)' : colors.primarySoft,
    },
    docTextWrap: {
      flex: 1,
    },
    docTitle: {
      fontFamily: fonts.bold,
      fontSize: 13,
      lineHeight: 18,
      color: colors.text,
      marginBottom: 2,
    },
    docNote: {
      fontFamily: fonts.regular,
      fontSize: 11,
      lineHeight: 15,
      color: colors.body,
    },
    instructionsCard: {
      backgroundColor: isDark ? colors.surface : colors.surfaceAlt,
    },
    instructionRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.s,
      marginBottom: spacing.s,
    },
    instructionText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.body,
    },
  });
