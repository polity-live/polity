import { useUserData } from '../hooks/useUserData';
import { useUserProfileForm } from '../hooks/useUserProfileForm';
import { useAvatarUpload } from '../hooks/useAvatarUpload';
import { useSubscriptionManagement } from '@/features/payments/hooks/useSubscriptionManagement';
import { useStripeCheckout } from '@/features/payments/hooks/useStripeCheckout';

interface UserEditProps {
  userId: string;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  onCancel: () => void;
}
import { UserEditView } from './UserEditView';
export function UserEdit({ userId, activeTab, onTabChange, onCancel }: UserEditProps) {
  const { user, isLoading } = useUserData(userId);

  const { formData, isSubmitting, handleSubmit, updateAboutContent, updateField } =
    useUserProfileForm({
      userId,
      user,
    });

  const { uploadAvatar } = useAvatarUpload({
    userId,
    onSuccess: avatarUrl => updateField('avatar', avatarUrl),
  });

  const {
    activeSubscription,
    hasStripeCustomer,
    isLoading: isSubscriptionLoading,
    statusData,
    statusError,
    isPlanActive,
    hasCustomPlan,
    getActivePlanAmount,
    fetchSubscription,
  } = useSubscriptionManagement({ userId: activeTab === 'subscriptions' ? userId : undefined });
  const pendingChange =
    activeSubscription?.cancelAtPeriodEnd && activeSubscription.currentPeriodEnd
      ? {
          target: 'free' as const,
          effectiveAt: activeSubscription.currentPeriodEnd,
        }
      : null;
  const {
    isCheckoutLoading,
    handleSubscribe,
    handleCustomAmount,
    handleCancelSubscription,
    handleManageBilling,
  } = useStripeCheckout({ userId, onSubscriptionChange: fetchSubscription });
  return (
    <UserEditView
      userId={userId}
      activeTab={activeTab}
      onTabChange={onTabChange}
      onCancel={onCancel}
      user={user}
      isLoading={isLoading}
      formData={formData}
      isSubmitting={isSubmitting}
      handleSubmit={handleSubmit}
      updateAboutContent={updateAboutContent}
      updateField={updateField}
      uploadAvatar={uploadAvatar}
      activeSubscription={activeSubscription}
      pendingChange={pendingChange}
      hasStripeCustomer={hasStripeCustomer}
      subscriptionStatus={{
        data: statusData,
        isLoading: isSubscriptionLoading,
        error: statusError,
      }}
      isPlanActive={isPlanActive}
      hasCustomPlan={hasCustomPlan}
      getActivePlanAmount={getActivePlanAmount}
      fetchSubscription={fetchSubscription}
      isCheckoutLoading={isCheckoutLoading}
      handleSubscribe={handleSubscribe}
      handleCustomAmount={handleCustomAmount}
      handleCancelSubscription={handleCancelSubscription}
      handleManageBilling={handleManageBilling}
    />
  );
}
