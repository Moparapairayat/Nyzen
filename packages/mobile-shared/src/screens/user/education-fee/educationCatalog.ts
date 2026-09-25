import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { extractApiErrorMessage } from '../../../services/ui/helpers';
import { userService } from '../../../services/ui/user';

/** A school, college or university fees can be paid to. */
export type Institution = {
  id: string;
  name: string;
  location: string;
  color: string;
  accountLabel: string;
  accountPlaceholder: string;
  fieldHint: string;
  minAmount: number;
  maxAmount: number;
  feeBdt: number;
  settlementEta: string;
  asksStudentName: boolean;
  asksProgram: boolean;
  asksSession: boolean;
  feeTypes: string[];
};

/** A student paid for before, to pay for again in one tap. */
export type SavedStudent = {
  key: string;
  institutionId: string;
  institutionName: string;
  studentId: string;
  studentName: string;
  program: string;
  academicSession: string;
  feeType: string;
  lastAmount: number;
  when: string;
};

/** Everything the education flow carries from one step to the next. */
export type EducationDraft = {
  institutionId: string;
  studentId?: string;
  studentName?: string;
  program?: string;
  academicSession?: string;
  feeType?: string;
  amount?: number;
};

const text = (value: unknown) => String(value ?? '').trim();

function toInstitution(row: any): Institution | null {
  const id = text(row?.id);
  const name = text(row?.name);
  if (!id || !name) return null;
  const feeTypes = Array.isArray(row?.fee_types) ? row.fee_types.map(text).filter(Boolean) : [];
  return {
    id,
    name,
    location: text(row?.location) || 'Bangladesh',
    color: text(row?.color),
    accountLabel: text(row?.account_label) || 'Student ID',
    accountPlaceholder: text(row?.account_placeholder) || 'Enter the student ID',
    fieldHint: text(row?.field_hint),
    minAmount: Number(row?.min_amount ?? 0) || 0,
    maxAmount: Number(row?.max_amount ?? 0) || 0,
    feeBdt: Number(row?.fee_bdt ?? 0) || 0,
    settlementEta: text(row?.settlement_eta),
    asksStudentName: Boolean(row?.supports_student_name),
    asksProgram: Boolean(row?.supports_program),
    asksSession: Boolean(row?.supports_academic_session),
    feeTypes: feeTypes.length ? feeTypes : ['Tuition'],
  };
}

/** The last four characters of a student ID, as "•• 4821". */
export const maskStudentId = (value: string) => (value.length > 4 ? `•• ${value.slice(-4)}` : value);

/** Institutions, and the students paid for recently, from the education catalog. */
export function useEducationCatalog() {
  const query = useQuery({
    queryKey: ['education-fee-catalog'],
    queryFn: () => userService.getEducationFeeCatalog(),
    staleTime: 30_000,
  });

  const institutions = useMemo<Institution[]>(() => {
    const rows = Array.isArray(query.data?.institutions) ? query.data.institutions : [];
    return rows.map(toInstitution).filter((item: Institution | null): item is Institution => item !== null);
  }, [query.data?.institutions]);

  // Recent payments, one per student at each institution, newest first.
  const savedStudents = useMemo<SavedStudent[]>(() => {
    const rows = Array.isArray(query.data?.recent_payments) ? query.data.recent_payments : [];
    const seen = new Set<string>();
    const list: SavedStudent[] = [];
    for (const row of rows) {
      const meta = row?.meta ?? {};
      const institutionName = text(row?.institution ?? meta.institution);
      const institutionId =
        text(row?.institution_id ?? meta.institution_id) ||
        institutions.find((item) => item.name.toLowerCase() === institutionName.toLowerCase())?.id ||
        '';
      const studentId = text(row?.student_id ?? meta.student_id);
      if (!institutionId || !studentId) continue;
      const key = `${institutionId}:${studentId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        institutionId,
        institutionName:
          institutionName || institutions.find((item) => item.id === institutionId)?.name || 'Institution',
        studentId,
        studentName: text(row?.student_name ?? meta.student_name),
        program: text(row?.program ?? meta.program),
        academicSession: text(row?.academic_session ?? meta.academic_session),
        feeType: text(row?.fee_type ?? meta.fee_type),
        lastAmount: Number(row?.payout_amount ?? row?.amount ?? 0) || 0,
        when: text(row?.created_at_diff),
      });
    }
    return list.slice(0, 8);
  }, [query.data?.recent_payments, institutions]);

  return {
    institutions,
    savedStudents,
    byId: (id: string) => institutions.find((item) => item.id === id) ?? null,
    isLoading: query.isLoading,
    error: query.isError
      ? extractApiErrorMessage(query.error, 'We couldn’t load the institutions. Please try again.')
      : null,
    refetch: query.refetch,
  };
}
