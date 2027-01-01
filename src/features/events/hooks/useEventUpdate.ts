import { useState, useEffect, useRef } from 'react';
import type { MutableJSONValue } from '@/zero/shared/helpers';
import type { Value } from 'platejs';
import { useNavigate } from '@tanstack/react-router';
import { toast } from '@/features/shared/ui/ui/sonner';
import { useEventData } from './useEventData';
import { useEventMutations } from './useEventMutations';
import { useEventActions } from '@/zero/events/useEventActions';
import { useCommonState, useCommonActions } from '@/zero/common';
import { useAuth } from '@/providers/auth-provider';
import { type Visibility } from '@/features/auth/logic/checkEntityAccess';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import {
  buildRecurringEventFields,
  moveRecurrenceStart,
} from '@/features/events/logic/buildRecurringEventFields';
import { buildEventTemporalFields } from '@/features/events/logic/buildEventTemporalFields';
import { getEventTimeSeriesValidationError } from '@/features/events/logic/eventTimeSeriesValidation';
import {
  getRecurrenceRuleTimeZone,
  parseRRuleToFormState,
  type RecurrenceFormState,
  type RecurrencePattern,
} from '@/features/events/logic/rruleHelpers';
import {
  EMPTY_RICH_TEXT_VALUE,
  richTextToPlainText,
  toRichTextValue,
  toZeroRichTextValue,
} from '@/features/shared/logic/richText';
import {
  formatLocalDateInput,
  formatLocalTimeInput,
  formatLocalDateTimeInput,
  getIsoWeekdayIndex,
} from '@/features/shared/logic/localDateTime';
import {
  normalizeDelegateElectionMode,
  type ElectionMode,
} from '@/features/elections/logic/electionMode';
import { isPositiveInteger } from '@/features/shared/logic/inputValidation';
import {
  DEFAULT_CHANGE_REQUEST_VOTE_ORDER,
  normalizeChangeRequestVoteOrder,
  type ChangeRequestVoteOrder,
} from '@/features/change-requests/logic/changeRequestVoteOrder';
import { waitForClientApply } from '@/zero/mutate-with-server-check';
import {
  isValidOptionalEventStreamUrl,
  normalizeEventStreamUrl,
} from '@/features/events/logic/eventStreamUrl';

type AttendanceMode = 'online' | 'hybrid' | 'offline';

export interface EventFormData {
  title: string;
  description: string;
  descriptionContent: Value;
  attendanceMode: AttendanceMode;
  locationName: string;
  onlineLink: string;
  streamUrl: string;
  country: string;
  region: string;
  postCode: string;
  city: string;
  street: string;
  houseNumber: string;
  latitude: number | null;
  longitude: number | null;
  location_kind: string | null;
  location_place_id: string | null;
  location_boundary_source: string | null;
  location_geometry: MutableJSONValue | null;
  location_bounds: MutableJSONValue | null;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  capacity: string;
  groupId: string;
  imageURL: string;
  videoURL: string;
  visibility: Visibility;
  tags: string[];
  registrationDeadline: string;
  amendmentDeadline: string;
  candidacyDeadline: string;
  delegatesNominationDeadline: string;
  delegateAllocationMode: 'ratio' | 'total';
  delegateTotalSeats: string;
  delegateMembersPerSeat: string;
  delegateElectionMode: ElectionMode;
  defaultFinalVoteDurationMinutes: string;
  genderQuotaEnabled: boolean;
  accreditationRequired: boolean;
  changeRequestVoteOrder: ChangeRequestVoteOrder;
  recurrencePattern: RecurrencePattern;
  recurrenceInterval: number;
  recurrenceWeekdays: number[];
  recurrenceEndDate: string;
}

const RECURRENCE_PATTERNS: RecurrencePattern[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
  'yearly',
  'four-yearly',
];

function normalizeRecurrencePattern(value: string | null | undefined): RecurrencePattern {
  return RECURRENCE_PATTERNS.includes(value as RecurrencePattern)
    ? (value as RecurrencePattern)
    : 'none';
}

function readRecurrence(
  event: NonNullable<ReturnType<typeof useEventData>['event']>
): RecurrenceFormState {
  if (!event.is_recurring) {
    return { pattern: 'none', interval: 1, weekdays: [], endDate: null };
  }

  let parsed: RecurrenceFormState | null = null;
  if (event.recurrence_rule) {
    try {
      parsed = parseRRuleToFormState(
        event.recurrence_rule,
        event.is_bookable ? null : event.timezone
      );
    } catch {
      // Older records can still use the individual recurrence columns.
    }
  }

  const recurrence = parsed ?? {
    pattern: normalizeRecurrencePattern(event.recurrence_pattern),
    interval: event.recurrence_interval ?? 1,
    weekdays: Array.isArray(event.recurrence_days)
      ? [...event.recurrence_days].sort((left, right) => left - right)
      : [],
    endDate: formatLocalDateInput(event.recurrence_end_date) || null,
  };
  if (recurrence.pattern === 'weekly' && recurrence.weekdays.length === 0 && event.start_date) {
    return { ...recurrence, weekdays: [getIsoWeekdayIndex(event.start_date)] };
  }
  return recurrence;
}

function recurrenceFromForm(form: EventFormData): RecurrenceFormState {
  return {
    pattern: form.recurrencePattern,
    interval: form.recurrenceInterval,
    weekdays: form.recurrenceWeekdays,
    endDate: form.recurrenceEndDate || null,
  };
}

function sameRecurrence(left: RecurrenceFormState, right: RecurrenceFormState) {
  return (
    left.pattern === right.pattern &&
    left.interval === right.interval &&
    left.endDate === right.endDate &&
    left.weekdays.length === right.weekdays.length &&
    left.weekdays.every(day => right.weekdays.includes(day))
  );
}

function resolveAttendanceMode(event: {
  attendance_mode?: string | null;
  location_type?: string | null;
}) {
  if (event.attendance_mode === 'online' || event.attendance_mode === 'hybrid') {
    return event.attendance_mode;
  }

  return event.location_type === 'online' ? 'online' : 'offline';
}

function createInitialEventFormData(): EventFormData {
  return {
    title: '',
    description: '',
    descriptionContent: EMPTY_RICH_TEXT_VALUE,
    attendanceMode: 'offline',
    locationName: '',
    onlineLink: '',
    streamUrl: '',
    country: '',
    region: '',
    postCode: '',
    city: '',
    street: '',
    houseNumber: '',
    latitude: null,
    longitude: null,
    location_kind: null,
    location_place_id: null,
    location_boundary_source: null,
    location_geometry: null,
    location_bounds: null,
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    capacity: '',
    groupId: '',
    imageURL: '',
    videoURL: '',
    visibility: 'public',
    tags: [],
    registrationDeadline: '',
    amendmentDeadline: '',
    candidacyDeadline: '',
    delegatesNominationDeadline: '',
    delegateAllocationMode: 'ratio',
    delegateTotalSeats: '',
    delegateMembersPerSeat: '10',
    delegateElectionMode: 'list',
    defaultFinalVoteDurationMinutes: '',
    genderQuotaEnabled: false,
    accreditationRequired: false,
    changeRequestVoteOrder: DEFAULT_CHANGE_REQUEST_VOTE_ORDER,
    recurrencePattern: 'none',
    recurrenceInterval: 1,
    recurrenceWeekdays: [],
    recurrenceEndDate: '',
  };
}

/**
 * Hook for event create/update functionality
 */
export function useEventUpdate(eventId: string, mode: 'create' | 'edit' = 'edit') {
  const navigate = useNavigate();
  const isCreating = mode === 'create';
  const { user } = useAuth();
  const { t } = useTranslation();

  const [formData, setFormData] = useState<EventFormData>(createInitialEventFormData);

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Always call the hook but pass undefined in create mode so no query fires
  const { event, isLoading: editLoading } = useEventData(isCreating ? undefined : eventId);
  const isLoading = isCreating ? false : editLoading;
  const { updateEvent } = useEventMutations(eventId);
  const { createEvent, updateEvent: updateEventAction } = useEventActions();
  const commonActions = useCommonActions();
  const {
    eventHashtags,
    allHashtags,
    isLoading: commonIsLoading,
  } = useCommonState({
    event_id: eventId,
    loadAllHashtags: true,
  });

  const initializedRef = useRef<string | null>(null);
  const hashtagsInitializedRef = useRef<string | null>(null);
  const formEntityIdRef = useRef(eventId);
  const initialTimesRef = useRef<Pick<
    EventFormData,
    'startDate' | 'startTime' | 'endDate' | 'endTime'
  > | null>(null);
  const syncedRecurrenceRef = useRef<RecurrenceFormState | null>(null);
  const syncedTitleRef = useRef('');
  const syncedEndDateRef = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    if (formEntityIdRef.current === eventId) return;

    formEntityIdRef.current = eventId;
    initializedRef.current = null;
    hashtagsInitializedRef.current = null;
    initialTimesRef.current = null;
    syncedRecurrenceRef.current = null;
    syncedTitleRef.current = '';
    syncedEndDateRef.current = undefined;
    setFormData(createInitialEventFormData());
  }, [eventId]);

  // Initialize hashtags from junction data once available
  useEffect(() => {
    if (
      !commonIsLoading &&
      (isCreating || event?.id === eventId) &&
      hashtagsInitializedRef.current !== eventId
    ) {
      hashtagsInitializedRef.current = eventId;
      const tags = (eventHashtags ?? []).map(j => j.hashtag?.tag).filter((t): t is string => !!t);
      setFormData(prev => ({ ...prev, tags }));
    }
  }, [commonIsLoading, event, eventHashtags, eventId, isCreating]);

  // Initialize form data only once when event first loads
  useEffect(() => {
    if (event && event.id === eventId && initializedRef.current !== eventId) {
      initializedRef.current = eventId;
      const title = event.title ?? '';
      syncedTitleRef.current = title;
      syncedEndDateRef.current = event.end_date;
      const recurrence = readRecurrence(event);
      syncedRecurrenceRef.current = recurrence;

      const initialTimes = {
        startDate: formatLocalDateInput(event.start_date),
        startTime: formatLocalTimeInput(event.start_date),
        endDate: formatLocalDateInput(event.end_date),
        endTime: formatLocalTimeInput(event.end_date),
      };
      initialTimesRef.current = initialTimes;

      setFormData(previous => ({
        title,
        description: richTextToPlainText(event.description ?? ''),
        descriptionContent: toRichTextValue(event.description ?? ''),
        attendanceMode: resolveAttendanceMode(event),
        locationName: event.location_name || '',
        onlineLink: event.location_url || '',
        streamUrl: event.stream_url || '',
        country: event.country || '',
        region: event.region || '',
        postCode: event.post_code || '',
        city: event.city || '',
        street: event.street || '',
        houseNumber: event.house_number || '',
        latitude: event.latitude ?? null,
        longitude: event.longitude ?? null,
        location_kind: event.location_kind ?? null,
        location_place_id: event.location_place_id ?? null,
        location_boundary_source: event.location_boundary_source ?? null,
        location_geometry: event.location_geometry ?? null,
        location_bounds: event.location_bounds ?? null,
        ...initialTimes,
        capacity: event.capacity?.toString() || '',
        groupId: event.group_id || '',
        imageURL: event.image_url || '',
        videoURL: event.video_url || '',
        visibility: (event.visibility as Visibility) ?? 'public',
        // Hashtag junction rows can resolve in the same render as the event.
        // Preserve the independently hydrated tags instead of overwriting them.
        tags: previous.tags,
        registrationDeadline: formatLocalDateTimeInput(event.registration_deadline),
        amendmentDeadline: formatLocalDateTimeInput(event.amendment_deadline),
        candidacyDeadline: formatLocalDateTimeInput(event.candidacy_deadline),
        delegatesNominationDeadline: formatLocalDateTimeInput(event.delegates_nomination_deadline),
        delegateAllocationMode:
          event.delegate_seat_allocation_type === 'fixed_total' || event.total_delegate_seats
            ? 'total'
            : 'ratio',
        delegateTotalSeats: event.total_delegate_seats?.toString() || '',
        delegateMembersPerSeat:
          event.main_group_delegate_allocation_mode &&
          !Number.isNaN(Number.parseInt(event.main_group_delegate_allocation_mode, 10))
            ? String(Math.max(1, Number.parseInt(event.main_group_delegate_allocation_mode, 10)))
            : '10',
        delegateElectionMode: normalizeDelegateElectionMode(event.delegate_election_mode),
        defaultFinalVoteDurationMinutes: event.default_final_vote_duration_seconds
          ? String(Math.max(1, Math.round(event.default_final_vote_duration_seconds / 60)))
          : '',
        genderQuotaEnabled: Boolean(event.gender_quota_enabled),
        accreditationRequired: Boolean(event.accreditation_required),
        changeRequestVoteOrder: normalizeChangeRequestVoteOrder(event.change_request_vote_order),
        recurrencePattern: recurrence.pattern,
        recurrenceInterval: recurrence.interval,
        recurrenceWeekdays: [...recurrence.weekdays],
        recurrenceEndDate: recurrence.endDate ?? '',
      }));
    }
  }, [event, eventId]);

  useEffect(() => {
    if (!event || event.id !== eventId) return;
    const previousRecurrence = syncedRecurrenceRef.current;
    const recurrence = readRecurrence(event);
    if (!previousRecurrence || sameRecurrence(previousRecurrence, recurrence)) return;
    syncedRecurrenceRef.current = recurrence;
    // The local replica may return a cached series before it receives the latest change.
    setFormData(previous =>
      sameRecurrence(recurrenceFromForm(previous), previousRecurrence)
        ? {
            ...previous,
            recurrencePattern: recurrence.pattern,
            recurrenceInterval: recurrence.interval,
            recurrenceWeekdays: [...recurrence.weekdays],
            recurrenceEndDate: recurrence.endDate ?? '',
          }
        : previous
    );
  }, [event, eventId]);

  useEffect(() => {
    if (!event || event.id !== eventId) return;
    const previousTitle = syncedTitleRef.current;
    const title = event.title ?? '';
    if (previousTitle === title) return;
    syncedTitleRef.current = title;
    setFormData(previous => (previous.title === previousTitle ? { ...previous, title } : previous));
  }, [event, eventId]);

  useEffect(() => {
    if (!event || event.id !== eventId || syncedEndDateRef.current === event.end_date) return;
    const previousEnd = syncedEndDateRef.current;
    const nextEnd = event.end_date;
    syncedEndDateRef.current = nextEnd;
    setFormData(previous => {
      if (
        previous.endDate !== formatLocalDateInput(previousEnd) ||
        previous.endTime !== formatLocalTimeInput(previousEnd)
      )
        return previous;
      return {
        ...previous,
        endDate: formatLocalDateInput(nextEnd),
        endTime: formatLocalTimeInput(nextEnd),
      };
    });
  }, [event, eventId]);

  // Update a single field
  const updateField = <K extends keyof EventFormData>(field: K, value: EventFormData[K]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const updateDescriptionContent = (value: Value) => {
    setFormData(prev => ({
      ...prev,
      description: richTextToPlainText(value),
      descriptionContent: value,
    }));
  };

  const timeSeriesValidationError = getEventTimeSeriesValidationError({
    startDate: formData.startDate,
    recurrencePattern: formData.recurrencePattern,
    recurrenceWeekdays: formData.recurrenceWeekdays,
  });

  const removeImage = () => {
    if (isCreating) {
      return;
    }

    updateEventAction({
      id: eventId,
      image_url: null,
    });
  };

  // Submit handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidOptionalEventStreamUrl(formData.streamUrl)) {
      toast.error(t('pages.create.event.streamUrlInvalid'));
      return;
    }
    setIsSubmitting(true);

    try {
      if (timeSeriesValidationError === 'missing-start-date') {
        toast.error(t('features.events.editPage.timeSeries.validation.startDateRequired'));
        return;
      }

      if (timeSeriesValidationError === 'missing-weekdays') {
        toast.error(t('features.events.editPage.timeSeries.validation.weekdaysRequired'));
        return;
      }

      if (
        formData.defaultFinalVoteDurationMinutes.trim() &&
        !isPositiveInteger(formData.defaultFinalVoteDurationMinutes)
      ) {
        toast.error(translateText('features.events.editPage.finalVoteDurationInvalid'));
        return;
      }

      const {
        start_date,
        end_date,
        registration_deadline,
        amendment_deadline,
        candidacy_deadline,
        delegates_nomination_deadline,
      } = buildEventTemporalFields({
        startDate: formData.startDate,
        startTime: formData.startTime,
        endDate: formData.endDate,
        endTime: formData.endTime,
        registrationDeadline: formData.registrationDeadline,
        amendmentDeadline: formData.amendmentDeadline,
        candidacyDeadline: formData.candidacyDeadline,
        delegatesNominationDeadline: formData.delegatesNominationDeadline,
      });
      const timeZone = event?.is_recurring
        ? (getRecurrenceRuleTimeZone(event.recurrence_rule) ??
          (event.is_bookable ? null : event.timezone))
        : Intl.DateTimeFormat().resolvedOptions().timeZone;
      const recurrence = recurrenceFromForm(formData);
      const defaultFinalVoteDurationSeconds = formData.defaultFinalVoteDurationMinutes.trim()
        ? // Submission validation above guarantees a positive integer here.
          Number.parseInt(formData.defaultFinalVoteDurationMinutes, 10) * 60
        : null;

      if (isCreating) {
        if (!user?.id) {
          toast.error(
            translateText('generated.inline.0477_you_must_be_logged_in_to_create_an_event_9cd6fe1e')
          );
          return;
        }

        const createData = {
          id: eventId,
          title: formData.title,
          description: formData.description
            ? toZeroRichTextValue(formData.descriptionContent)
            : null,
          attendance_mode: formData.attendanceMode,
          location_type: formData.attendanceMode === 'online' ? 'online' : 'physical',
          location_name:
            formData.attendanceMode !== 'online' ? formData.locationName || null : null,
          location_url: formData.attendanceMode !== 'offline' ? formData.onlineLink || null : null,
          stream_url: normalizeEventStreamUrl(formData.streamUrl),
          country: formData.attendanceMode !== 'online' ? formData.country || null : null,
          region: formData.attendanceMode !== 'online' ? formData.region || null : null,
          post_code: formData.attendanceMode !== 'online' ? formData.postCode || null : null,
          city: formData.attendanceMode !== 'online' ? formData.city || null : null,
          street: formData.attendanceMode !== 'online' ? formData.street || null : null,
          house_number: formData.attendanceMode !== 'online' ? formData.houseNumber || null : null,
          latitude: formData.attendanceMode !== 'online' ? formData.latitude : null,
          longitude: formData.attendanceMode !== 'online' ? formData.longitude : null,
          location_kind: formData.attendanceMode !== 'online' ? formData.location_kind : null,
          location_place_id:
            formData.attendanceMode !== 'online' ? formData.location_place_id : null,
          location_boundary_source:
            formData.attendanceMode !== 'online' ? formData.location_boundary_source : null,
          location_geometry:
            formData.attendanceMode !== 'online' ? formData.location_geometry : null,
          location_bounds: formData.attendanceMode !== 'online' ? formData.location_bounds : null,
          start_date,
          end_date,
          visibility: formData.visibility,
          image_url: formData.imageURL || null,
          video_url: formData.videoURL || null,
          capacity: formData.capacity ? parseInt(formData.capacity, 10) : null,
          group_id: formData.groupId || null,
          creator_id: user.id,
          delegates_nomination_deadline,
          has_delegates: event?.event_type === 'delegate_assembly',
          delegate_seat_allocation_type:
            event?.event_type === 'delegate_assembly'
              ? formData.delegateAllocationMode === 'total'
                ? 'fixed_total'
                : 'members_per_delegate'
              : null,
          total_delegate_seats:
            event?.event_type === 'delegate_assembly' && formData.delegateAllocationMode === 'total'
              ? Math.max(1, Number.parseInt(formData.delegateTotalSeats, 10) || 1)
              : null,
          main_group_delegate_allocation_mode:
            event?.event_type === 'delegate_assembly' && formData.delegateAllocationMode === 'ratio'
              ? String(Math.max(1, Number.parseInt(formData.delegateMembersPerSeat, 10) || 1))
              : null,
          delegate_election_mode:
            event?.event_type === 'delegate_assembly' ? formData.delegateElectionMode : null,
          default_final_vote_duration_seconds: defaultFinalVoteDurationSeconds,
          gender_quota_enabled: formData.genderQuotaEnabled,
          accreditation_required: formData.accreditationRequired,
          change_request_vote_order: formData.changeRequestVoteOrder,
          ...buildRecurringEventFields({
            isRecurring: recurrence.pattern !== 'none',
            startAt: start_date,
            timeZone,
            recurrence,
          }),
        };

        await waitForClientApply(createEvent(createData));
      } else {
        if (!event) {
          toast.error(translateText('generated.inline.0478_no_event_data_to_update_e4627a29'));
          return;
        }

        const initialTimes = initialTimesRef.current;
        const startChanged =
          formData.startDate !== initialTimes?.startDate ||
          formData.startTime !== initialTimes?.startTime;
        const endChanged =
          formData.endDate !== formatLocalDateInput(event.end_date) ||
          formData.endTime !== formatLocalTimeInput(event.end_date);
        const syncedRecurrence = syncedRecurrenceRef.current;
        const recurrenceChanged =
          !syncedRecurrence || !sameRecurrence(recurrence, syncedRecurrence);
        // Existing rules may contain limits or constraints that the form does not represent.
        const recurringFields = recurrenceChanged
          ? buildRecurringEventFields({
              isRecurring: recurrence.pattern !== 'none',
              startAt: startChanged ? start_date : event.start_date,
              timeZone,
              recurrence,
            })
          : startChanged && start_date != null && event.is_recurring && event.recurrence_rule
            ? { recurrence_rule: moveRecurrenceStart(event.recurrence_rule, start_date, timeZone) }
            : {};
        const updateData = {
          id: eventId,
          ...(formData.title !== syncedTitleRef.current ? { title: formData.title } : {}),
          description: formData.description
            ? toZeroRichTextValue(formData.descriptionContent)
            : null,
          attendance_mode: formData.attendanceMode,
          location_type: formData.attendanceMode === 'online' ? 'online' : 'physical',
          location_name:
            formData.attendanceMode !== 'online' ? formData.locationName || null : null,
          location_url: formData.attendanceMode !== 'offline' ? formData.onlineLink || null : null,
          stream_url: normalizeEventStreamUrl(formData.streamUrl),
          country: formData.attendanceMode !== 'online' ? formData.country || null : null,
          region: formData.attendanceMode !== 'online' ? formData.region || null : null,
          post_code: formData.attendanceMode !== 'online' ? formData.postCode || null : null,
          city: formData.attendanceMode !== 'online' ? formData.city || null : null,
          street: formData.attendanceMode !== 'online' ? formData.street || null : null,
          house_number: formData.attendanceMode !== 'online' ? formData.houseNumber || null : null,
          latitude: formData.attendanceMode !== 'online' ? formData.latitude : null,
          longitude: formData.attendanceMode !== 'online' ? formData.longitude : null,
          location_kind: formData.attendanceMode !== 'online' ? formData.location_kind : null,
          location_place_id:
            formData.attendanceMode !== 'online' ? formData.location_place_id : null,
          location_boundary_source:
            formData.attendanceMode !== 'online' ? formData.location_boundary_source : null,
          location_geometry:
            formData.attendanceMode !== 'online' ? formData.location_geometry : null,
          location_bounds: formData.attendanceMode !== 'online' ? formData.location_bounds : null,
          ...(startChanged ? { start_date } : {}),
          ...(endChanged ? { end_date } : {}),
          visibility: formData.visibility,
          image_url: formData.imageURL || null,
          video_url: formData.videoURL || null,
          capacity: formData.capacity ? parseInt(formData.capacity, 10) : null,
          group_id: formData.groupId || null,
          registration_deadline,
          amendment_deadline,
          candidacy_deadline,
          delegates_nomination_deadline,
          has_delegates: event.event_type === 'delegate_assembly',
          delegate_seat_allocation_type:
            event.event_type === 'delegate_assembly'
              ? formData.delegateAllocationMode === 'total'
                ? 'fixed_total'
                : 'members_per_delegate'
              : null,
          total_delegate_seats:
            event.event_type === 'delegate_assembly' && formData.delegateAllocationMode === 'total'
              ? Math.max(1, Number.parseInt(formData.delegateTotalSeats, 10) || 1)
              : null,
          main_group_delegate_allocation_mode:
            event.event_type === 'delegate_assembly' && formData.delegateAllocationMode === 'ratio'
              ? String(Math.max(1, Number.parseInt(formData.delegateMembersPerSeat, 10) || 1))
              : null,
          delegate_election_mode:
            event.event_type === 'delegate_assembly' ? formData.delegateElectionMode : null,
          default_final_vote_duration_seconds: defaultFinalVoteDurationSeconds,
          gender_quota_enabled: formData.genderQuotaEnabled,
          accreditation_required: formData.accreditationRequired,
          change_request_vote_order: formData.changeRequestVoteOrder,
          ...recurringFields,
        };

        const result = await updateEvent(updateData);
        if (!result.success) {
          return;
        }
      }

      // Sync hashtags via junction tables
      await commonActions.syncEntityHashtags(
        'event',
        eventId,
        formData.tags,
        eventHashtags ?? [],
        allHashtags ?? []
      );

      navigate({ to: `/event/${eventId}` });
    } catch (error) {
      console.error(isCreating ? 'Create error:' : 'Update error:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    formData,
    setFormData,
    updateField,
    updateDescriptionContent,
    timeSeriesValidationError,
    removeImage,
    handleSubmit,
    isSubmitting,
    event,
    isLoading,
    isCreating,
  };
}
