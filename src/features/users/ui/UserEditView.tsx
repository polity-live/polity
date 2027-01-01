import { UserProfileEditForm } from './UserProfileEditForm';
import { translate as translateText } from '@/features/shared/hooks/use-translation';
import { PageSkeleton } from '@/features/shared/ui/feedback';
import type { SubscriptionStatusViewProps } from '@/features/payments/ui/SubscriptionStatusView';
export interface UserEditViewProps {
  userId: any;
  activeTab: any;
  onTabChange: any;
  onCancel: () => void;
  user: any;
  isLoading: any;
  formData: any;
  isSubmitting: any;
  handleSubmit: any;
  updateAboutContent: any;
  updateField: any;
  uploadAvatar: any;
  activeSubscription: any;
  pendingChange: any;
  hasStripeCustomer: any;
  subscriptionStatus: SubscriptionStatusViewProps;
  isPlanActive: any;
  hasCustomPlan: any;
  getActivePlanAmount: any;
  fetchSubscription: () => Promise<void>;
  isCheckoutLoading: any;
  handleSubscribe: any;
  handleCustomAmount: any;
  handleCancelSubscription: any;
  handleManageBilling: any;
}

export function UserEditView({
  userId,
  activeTab,
  onTabChange,
  onCancel,
  isLoading,
  formData,
  isSubmitting,
  handleSubmit,
  updateAboutContent,
  updateField,
  uploadAvatar,
  activeSubscription,
  pendingChange,
  hasStripeCustomer,
  subscriptionStatus,
  isPlanActive,
  hasCustomPlan,
  getActivePlanAmount,
  fetchSubscription,
  isCheckoutLoading,
  handleSubscribe,
  handleCustomAmount,
  handleCancelSubscription,
  handleManageBilling,
}: UserEditViewProps) {
  if (isLoading) {
    return (
      <PageSkeleton
        variant="settings"
        label={translateText('common.loading.pageSkeleton.profile')}
      />
    );
  }

  return (
    <UserProfileEditForm
      formData={formData}
      isSubmitting={isSubmitting}
      userId={userId}
      activeTab={activeTab}
      onTabChange={onTabChange}
      activeSubscriptionAmount={getActivePlanAmount()}
      pendingChange={pendingChange}
      hasStripeCustomer={hasStripeCustomer}
      subscriptionStatus={subscriptionStatus}
      onRetrySubscription={fetchSubscription}
      isCheckoutLoading={isCheckoutLoading}
      isPlanActive={isPlanActive}
      hasCustomPlan={hasCustomPlan()}
      onSubmit={handleSubmit}
      onCancel={onCancel}
      onAvatarUpload={uploadAvatar}
      onAboutContentChange={updateAboutContent}
      onFieldChange={updateField}
      onSubscribe={handleSubscribe}
      onCustomAmount={handleCustomAmount}
      onCancelSubscription={() =>
        activeSubscription?.id ? handleCancelSubscription(activeSubscription.id) : undefined
      }
      onManageBilling={handleManageBilling}
    />
  );
}
