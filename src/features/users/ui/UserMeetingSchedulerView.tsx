'use client';

import { DescriptionEditor } from '@/features/shared/ui/form/DescriptionEditor';
import { FormControlInput, FormControlLabel } from '@/features/shared/ui/form';
import { ScrollableDialogContent } from '@/features/shared/ui/dialog';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/features/shared/ui/ui/card';
import { Button } from '@/features/shared/ui/ui/button';
import { Calendar } from '@/features/shared/ui/ui/calendar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/features/shared/ui/ui/tabs';
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/features/shared/ui/ui/dialog';
import { startOfDay, isPast } from 'date-fns';
import {
  Calendar as CalendarIcon,
  Clock,
  ExternalLink,
  MapPin,
  Users,
  Video,
  Plus,
} from 'lucide-react';
import { de } from 'date-fns/locale/de';
import { useSwipeNavigation } from '@/features/shared/hooks/useSwipeNavigation';
import { scheduleLabels } from '@/features/timeline/ui/cards/ScheduleDetails';
import { MeetingInstanceCard } from '@/features/meet/ui/MeetingInstanceCard';
import type { MeetingInstance } from '@/features/meet/hooks/useMeetPage';
import { SharedCalendarHeader } from '@/features/events/ui/calendar/SharedCalendarHeader';
import {
  MeetingListView,
  MeetingMonthView,
  MeetingWeekView,
} from '@/features/meet/ui/MeetingCalendarViews';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { PageSkeleton } from '@/features/shared/ui/feedback';
export interface UserMeetingSchedulerViewProps {
  allInstances: any;
  canSaveMeeting: any;
  currentViewTitle: any;
  editDate: any;
  editDescription: any;
  editDuration: any;
  editLocation: any;
  editLocationUrl: any;
  editMaxBookings: any;
  editTime: any;
  editTitle: any;
  editType: any;
  editingMeetingId: any;
  editingRecurringSeries: any;
  filteredInstances: any;
  getInstancesForDate: any;
  goToNext: any;
  goToPrevious: any;
  goToToday: any;
  handleBookMeeting: any;
  handleCancelBooking: any;
  handleDeleteMeeting: any;
  handleEditDialogOpenChange: any;
  handleSubmitEdit: any;
  handleUpdateMeeting: any;
  isBookingDialogOpen: any;
  isEditDialogOpen: any;
  isLoading: any;
  isAuthenticated: boolean;
  isOwner: any;
  meetings: any;
  navigate: any;
  openBookingDialog: any;
  openCreateEventFlow: any;
  openEditDialog: any;
  owner: any;
  resetEditForm: any;
  selectedDate: any;
  selectedInstance: MeetingInstance | null;
  setEditDate: any;
  setEditDescription: any;
  setEditDuration: any;
  setEditLocation: any;
  setEditLocationUrl: any;
  setEditMaxBookings: any;
  setEditTime: any;
  setEditTitle: any;
  setEditType: any;
  setEditingMeetingId: any;
  setEditingRecurringSeries: any;
  setIsBookingDialogOpen: any;
  setIsEditDialogOpen: any;
  setSelectedDate: any;
  setView: any;
  trimmedEditTitle: any;
  userId: any;
  view: any;
}

export function UserMeetingSchedulerView({
  allInstances,
  canSaveMeeting,
  currentViewTitle,
  editDate,
  editDescription,
  editDuration,
  editLocation,
  editLocationUrl,
  editMaxBookings,
  editTime,
  editTitle,
  editType,
  editingRecurringSeries,
  filteredInstances,
  getInstancesForDate,
  goToNext,
  goToPrevious,
  goToToday,
  handleBookMeeting,
  handleCancelBooking,
  handleDeleteMeeting,
  handleEditDialogOpenChange,
  handleSubmitEdit,
  isBookingDialogOpen,
  isEditDialogOpen,
  isLoading,
  isAuthenticated,
  isOwner,
  meetings,
  openBookingDialog,
  openCreateEventFlow,
  openEditDialog,
  owner,
  selectedDate,
  selectedInstance,
  setEditDate,
  setEditDescription,
  setEditDuration,
  setEditLocation,
  setEditLocationUrl,
  setEditMaxBookings,
  setEditTime,
  setEditTitle,
  setEditType,
  setIsBookingDialogOpen,
  setSelectedDate,
  setView,
  userId,
  view,
}: UserMeetingSchedulerViewProps) {
  const { language } = useTranslation();
  const locale = language === 'de' ? 'de-DE' : 'en-US';
  const { handlers } = useSwipeNavigation({
    enabled: (view === 'month' || view === 'week') && !isBookingDialogOpen && !isEditDialogOpen,
    keyboardMode: 'scoped',
    onSwipeNext: goToNext,
    onSwipePrev: goToPrevious,
  });
  if (isLoading) {
    return <PageSkeleton variant="calendar" />;
  }

  // Booked instances (for bookings tab)
  const bookedInstances = allInstances.filter((inst: any) =>
    isOwner ? inst.bookingCount > 0 : inst.isBookedByMe
  );
  const selectedInstanceOnlineUrl = selectedInstance?.locationUrl ?? selectedInstance?.streamUrl;
  const bookingStatus = getBookingStatus(selectedInstance);

  return (
    <div data-meeting-scheduler data-calendar-view={view} className="w-full">
      <div
        {...handlers}
        data-calendar-period={view !== 'list' || undefined}
        style={{ touchAction: view === 'month' ? 'pan-y pinch-zoom' : 'auto' }}
      >
        <SharedCalendarHeader
          viewMode={view}
          setViewMode={setView}
          currentViewTitle={currentViewTitle}
          onPrevious={goToPrevious}
          onNext={goToNext}
          onToday={goToToday}
          title={
            isOwner
              ? translateText('pages.user.meet.ownerTitle')
              : translateText('pages.user.meet.visitorTitle', {
                  name:
                    owner?.first_name ||
                    translateText('pages.user.invitations.preview.userFallback'),
                })
          }
          actions={
            isOwner ? (
              <Button onClick={openCreateEventFlow} data-action-id="users.meet.offer.create">
                <Plus className="mr-2 h-4 w-4" />
                {translateText('features.meet.scheduler.offer')}
              </Button>
            ) : undefined
          }
        />

        <p className="text-muted-foreground mb-4 max-w-3xl text-sm">
          {isOwner
            ? translateText('features.meet.scheduler.ownerDescription')
            : translateText('features.meet.scheduler.visitorDescription', {
                name:
                  owner?.first_name || translateText('generated.inline.0150_this_user_a0fbee4e'),
              })}
        </p>

        {view === 'list' && (
          <MeetingListView
            instances={filteredInstances}
            selectedDate={selectedDate}
            isOwner={isOwner}
            onBook={isAuthenticated ? openBookingDialog : undefined}
            onCancel={isAuthenticated ? handleCancelBooking : undefined}
            onDelete={isAuthenticated ? handleDeleteMeeting : undefined}
            onSelectInstance={
              isAuthenticated ? (isOwner ? openEditDialog : openBookingDialog) : undefined
            }
            creatorId={userId}
          />
        )}

        {view === 'week' && (
          <MeetingWeekView
            selectedDate={selectedDate}
            onDateSelect={setSelectedDate}
            getInstancesForDate={getInstancesForDate}
            onSelectInstance={
              isAuthenticated ? (isOwner ? openEditDialog : openBookingDialog) : undefined
            }
          />
        )}

        {view === 'month' && (
          <MeetingMonthView
            selectedDate={selectedDate}
            onDateSelect={setSelectedDate}
            getInstancesForDate={getInstancesForDate}
            onSelectInstance={
              isAuthenticated ? (isOwner ? openEditDialog : openBookingDialog) : undefined
            }
          />
        )}
      </div>
      {/* Tabs: Manage Meetings / Bookings */}
      {isAuthenticated ? (
        <Tabs
          defaultValue={isOwner ? 'manage' : 'bookings'}
          className="mt-6 w-full min-w-0 space-y-4 border-t pt-5"
        >
          <TabsList className="scrollbar-hide max-w-full justify-start overflow-x-auto">
            {isOwner && (
              <TabsTrigger value="manage" data-action-id="users.meet.tab.manage">
                {translateText('features.meet.scheduler.manage')}
              </TabsTrigger>
            )}
            <TabsTrigger value="bookings" data-action-id="users.meet.tab.bookings">
              {isOwner
                ? translateText('features.meet.scheduler.received')
                : translateText('features.meet.scheduler.personalBookings')}
            </TabsTrigger>
          </TabsList>

          {isOwner && (
            <TabsContent value="manage" className="space-y-6">
              <Card surface="canvas">
                <CardHeader>
                  <CardTitle>{translateText('features.meet.scheduler.all')}</CardTitle>
                  <CardDescription>
                    {translateText('features.meet.scheduler.review')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {meetings.length === 0 && (
                    <div className="mb-4">
                      <Button
                        variant="outline"
                        onClick={openCreateEventFlow}
                        data-action-id="users.meet.offer.create"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        {translateText('features.meet.scheduler.offer')}
                      </Button>
                    </div>
                  )}
                  <div className="space-y-3">
                    {allInstances
                      .filter((inst: any) => inst.endDate > Date.now())
                      .map((inst: any) => (
                        <MeetingInstanceCard
                          key={inst.id}
                          instance={inst}
                          isOwner={isOwner}
                          onBook={openBookingDialog}
                          onCancel={handleCancelBooking}
                          onDelete={handleDeleteMeeting}
                          onSelect={openEditDialog}
                        />
                      ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="bookings" className="space-y-6">
            <Card surface="canvas">
              <CardHeader>
                <CardTitle>
                  {isOwner
                    ? translateText('features.meet.scheduler.receivedTitle')
                    : translateText('features.meet.scheduler.personalBookings')}
                </CardTitle>
                <CardDescription>
                  {isOwner
                    ? translateText('features.meet.scheduler.receivedDescription')
                    : translateText('features.meet.scheduler.bookedDescription')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {bookedInstances.length > 0 ? (
                    bookedInstances.map((inst: any) => (
                      <MeetingInstanceCard
                        key={inst.id}
                        instance={inst}
                        isOwner={isOwner}
                        onBook={openBookingDialog}
                        onCancel={handleCancelBooking}
                        onDelete={handleDeleteMeeting}
                        onSelect={isOwner ? openEditDialog : undefined}
                      />
                    ))
                  ) : (
                    <p className="text-muted-foreground py-8 text-center text-sm">
                      {translateText('features.meet.scheduler.upcoming')}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      ) : null}

      {/* Booking Dialog */}
      {isAuthenticated ? (
        <Dialog open={isBookingDialogOpen} onOpenChange={setIsBookingDialogOpen}>
          <ScrollableDialogContent data-meeting-dialog="booking" className="gap-4 p-5 sm:p-6">
            <DialogHeader>
              <DialogTitle>{translateText('features.meet.scheduler.book')}</DialogTitle>
              <DialogDescription>
                {translateText('features.meet.scheduler.confirmText')}
              </DialogDescription>
            </DialogHeader>
            {selectedInstance && (
              <div className="space-y-4">
                <div className="rounded-lg bg-[var(--ui-field)] p-4 [overflow-wrap:anywhere]">
                  <div className="space-y-2">
                    <h4 className="text-lg leading-tight font-bold tracking-tight">
                      {selectedInstance.title}
                    </h4>
                    <div className="flex items-center gap-2 text-sm">
                      <CalendarIcon className="h-4 w-4" />
                      {new Date(selectedInstance.startDate).toLocaleDateString(locale, {
                        dateStyle: 'full',
                      })}
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                      <Clock className="h-4 w-4" />
                      {
                        scheduleLabels(
                          new Date(selectedInstance.startDate),
                          language,
                          new Date(selectedInstance.endDate)
                        ).time
                      }
                    </div>
                    {selectedInstance.locationName && (
                      <div className="flex items-center gap-2 text-sm">
                        <MapPin className="h-4 w-4" />
                        {selectedInstance.locationName}
                      </div>
                    )}
                    {selectedInstanceOnlineUrl && (
                      <a
                        href={selectedInstanceOnlineUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline"
                        data-action-id="users.meet.online.open"
                      >
                        <Video className="h-4 w-4" />
                        {translateText('generated.inline.1162_open_online_meeting_link_ec74dc3b')}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {selectedInstance.bookingCount > 0 && (
                      <div className="text-muted-foreground text-sm">
                        {selectedInstance.bookingCount} / {selectedInstance.maxBookings}{' '}
                        {translateText('features.meet.scheduler.taken')}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <p data-booking-status={bookingStatus} className="text-sm font-semibold" role="status">
              {translateText(`features.meet.bookingStatus.${bookingStatus}`)}
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setIsBookingDialogOpen(false)}
                data-action-id="users.meet.booking.cancel"
              >
                {translateText('common.actions.cancel')}
              </Button>
              <Button
                onClick={() => selectedInstance && handleBookMeeting(selectedInstance)}
                disabled={bookingStatus !== 'available'}
                data-action-id="users.meet.booking.confirm"
              >
                {translateText('features.meet.scheduler.confirm')}
              </Button>
            </DialogFooter>
          </ScrollableDialogContent>
        </Dialog>
      ) : null}

      {isAuthenticated ? (
        <Dialog open={isEditDialogOpen} onOpenChange={handleEditDialogOpenChange}>
          <ScrollableDialogContent
            data-meeting-dialog="edit"
            className="flex max-w-2xl flex-col gap-0 overflow-hidden p-0"
          >
            <DialogHeader separator className="shrink-0 gap-1 px-4 py-4 sm:px-6 sm:py-5">
              <DialogTitle>{translateText('features.meet.scheduler.edit')}</DialogTitle>
              <DialogDescription>
                {translateText('features.meet.scheduler.editDetails')}{' '}
                {editingRecurringSeries ? translateText('features.meet.scheduler.series') : ''}
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-auto overflow-y-auto px-4 py-4 sm:px-6">
              <div className="space-y-4 pb-2">
                <div className="space-y-2">
                  <FormControlLabel>
                    {translateText('features.meet.scheduler.type')}
                  </FormControlLabel>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={editType === 'one-on-one' ? 'default' : 'outline'}
                      aria-pressed={editType === 'one-on-one'}
                      className="h-auto min-h-11 min-w-0 gap-1.5 px-1.5 py-2 leading-snug whitespace-normal"
                      onClick={() => setEditType('one-on-one')}
                      data-action-id="users.meet.edit-type.one-on-one"
                    >
                      {translateText('features.meet.scheduler.personal')}
                    </Button>
                    <Button
                      type="button"
                      variant={editType === 'public-meeting' ? 'default' : 'outline'}
                      aria-pressed={editType === 'public-meeting'}
                      className="h-auto min-h-11 min-w-0 gap-1.5 px-1.5 py-2 leading-snug whitespace-normal"
                      onClick={() => setEditType('public-meeting')}
                      data-action-id="users.meet.edit-type.public"
                    >
                      <Users className="h-4 w-4" />
                      {translateText('features.meet.scheduler.public')}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <FormControlLabel htmlFor="edit-meeting-title">
                    {translateText('generated.inline.0028_title_768e0c1c')}
                  </FormControlLabel>
                  <FormControlInput
                    id="edit-meeting-title"
                    value={editTitle}
                    onChange={event => setEditTitle(event.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <FormControlLabel htmlFor="edit-meeting-description">
                    {translateText('generated.inline.0030_description_55f8ebc8')}
                  </FormControlLabel>
                  <DescriptionEditor
                    id="edit-meeting-description"
                    ariaLabel={translateText('generated.inline.0030_description_55f8ebc8')}
                    value={editDescription}
                    onChange={setEditDescription}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <FormControlLabel htmlFor="edit-meeting-location">
                      {translateText('features.meet.scheduler.place')}
                    </FormControlLabel>
                    <FormControlInput
                      id="edit-meeting-location"
                      value={editLocation}
                      onChange={event => setEditLocation(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <FormControlLabel htmlFor="edit-meeting-location-url">
                      {translateText('features.meet.scheduler.url')}
                    </FormControlLabel>
                    <FormControlInput
                      id="edit-meeting-location-url"
                      type="url"
                      value={editLocationUrl}
                      onChange={event => setEditLocationUrl(event.target.value)}
                    />
                  </div>
                </div>

                {editType === 'public-meeting' && (
                  <div className="space-y-2">
                    <FormControlLabel htmlFor="edit-max-bookings">
                      {translateText('features.meet.scheduler.capacity')}
                    </FormControlLabel>
                    <FormControlInput
                      id="edit-max-bookings"
                      type="number"
                      min="1"
                      max="100"
                      value={editMaxBookings}
                      onChange={event => setEditMaxBookings(event.target.value)}
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <FormControlLabel>
                    {translateText('generated.inline.0277_date_eb9a4bc1')}
                  </FormControlLabel>
                  <Calendar
                    mode="single"
                    selected={editDate}
                    onSelect={setEditDate}
                    locale={language === 'de' ? de : undefined}
                    weekStartsOn={0}
                    className="w-full rounded-lg bg-[var(--ui-field)] p-2"
                    disabled={date => isPast(startOfDay(date))}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 [&>div]:min-w-0">
                  <div className="space-y-2">
                    <FormControlLabel htmlFor="edit-meeting-time">
                      {translateText('features.meet.scheduler.time')}
                    </FormControlLabel>
                    <FormControlInput
                      id="edit-meeting-time"
                      type="time"
                      value={editTime}
                      onChange={event => setEditTime(event.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <FormControlLabel htmlFor="edit-meeting-duration">
                      {translateText('features.meet.scheduler.duration')}
                    </FormControlLabel>
                    <FormControlInput
                      id="edit-meeting-duration"
                      type="number"
                      min="15"
                      step="15"
                      value={editDuration}
                      onChange={event => setEditDuration(event.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 border-t px-4 pt-3 sm:px-6 sm:pb-4">
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    handleEditDialogOpenChange(false);
                  }}
                  data-action-id="users.meet.edit.cancel"
                >
                  {translateText('common.actions.cancel')}
                </Button>
                <Button
                  onClick={handleSubmitEdit}
                  disabled={!canSaveMeeting}
                  data-action-id="users.meet.edit.save"
                >
                  {translateText('features.meet.scheduler.save')}
                </Button>
              </DialogFooter>
            </div>
          </ScrollableDialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

function getBookingStatus(instance: MeetingInstance | null) {
  if (!instance?.isBookable || isPast(instance.endDate)) return 'unavailable';
  if (instance.isBookedByMe) return 'booked';
  if (instance.bookingCount >= instance.maxBookings) return 'full';
  return 'available';
}
