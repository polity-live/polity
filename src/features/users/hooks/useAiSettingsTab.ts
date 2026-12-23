import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@/features/shared/ui/ui/sonner';
import { DEFAULT_AI_SKILLS } from '@/features/assistant/logic/defaultAiSkills';
import type { AiCredentialSource, AiProvider } from '@/lib/ai/schemas';
import { DEFAULT_AI_TOOLS, type AiToolName } from '@/lib/ai/defaultAiTools';
import {
  useTranslation,
  translate as translateText,
} from '@/features/shared/hooks/use-translation';
import { useAuth } from '@/providers/auth-provider';
import { useAiActions } from '@/zero/ai/useAiActions';
import { useAiState } from '@/zero/ai/useAiState';
import { serverConfirmed, waitForClientApply } from '@/zero/mutate-with-server-check';

export interface AiCredentialSummary {
  provider: AiProvider;
  has_key: boolean;
  key_hint: string | null;
  updated_at: string | null;
}

export interface AiCatalogModel {
  provider: AiProvider;
  id: string;
  label: string;
  source: AiCredentialSource;
  free: boolean;
  supports_reasoning_effort: boolean;
  context_window: number | null;
}

interface AiCatalogResponse {
  credentials: AiCredentialSummary[];
  models: AiCatalogModel[];
}

interface SkillFormState {
  name: string;
  slug: string;
  aliases: string;
  systemPrompt: string;
}

type SkillFormField = keyof SkillFormState;

type SkillFormTouchedState = Record<SkillFormField, boolean>;

interface SkillFormErrors {
  name: string | null;
  slug: string | null;
  aliases: string | null;
  systemPrompt: string | null;
}

interface PendingSkillDeletion {
  id: string;
  name: string;
}

const PROVIDERS: readonly AiProvider[] = ['openrouter', 'openai', 'anthropic'];
const CATALOG_ERROR_TOAST_ID = 'ai-settings-catalog-error';

function slugifySkillName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const EMPTY_SKILL_FORM: SkillFormState = {
  name: '',
  slug: '',
  aliases: '',
  systemPrompt: '',
};

const EMPTY_SKILL_FORM_TOUCHED: SkillFormTouchedState = {
  name: false,
  slug: false,
  aliases: false,
  systemPrompt: false,
};

const SKILL_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function useAiSettingsTab() {
  const { session } = useAuth();
  const { t } = useTranslation();
  const { skills, tools } = useAiState();
  const aiActions = useAiActions();
  const catalogRequest = useRef<AbortController | null>(null);
  const credentialRequest = useRef<AbortController | null>(null);

  const [credentials, setCredentials] = useState<AiCredentialSummary[]>([]);
  const [models, setModels] = useState<AiCatalogModel[]>([]);
  const [providerInputs, setProviderInputs] = useState<Record<AiProvider, string>>({
    openrouter: '',
    openai: '',
    anthropic: '',
  });
  const [isCatalogLoading, setIsCatalogLoading] = useState(false);
  const [savingProvider, setSavingProvider] = useState<AiProvider | null>(null);
  const [deletingProvider, setDeletingProvider] = useState<AiProvider | null>(null);
  const [isSkillDialogOpen, setIsSkillDialogOpen] = useState(false);
  const [isSavingSkill, setIsSavingSkill] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [editingBuiltInSlug, setEditingBuiltInSlug] = useState<string | null>(null);
  const [skillForm, setSkillForm] = useState<SkillFormState>(EMPTY_SKILL_FORM);
  const [skillFormTouched, setSkillFormTouched] =
    useState<SkillFormTouchedState>(EMPTY_SKILL_FORM_TOUCHED);
  const [hasAttemptedSkillSubmit, setHasAttemptedSkillSubmit] = useState(false);
  const [pendingSkillDeletion, setPendingSkillDeletion] = useState<PendingSkillDeletion | null>(
    null
  );
  const [isDeletingSkill, setIsDeletingSkill] = useState(false);

  const credentialsByProvider = useMemo(() => {
    const byProvider = new Map(credentials.map(credential => [credential.provider, credential]));

    return PROVIDERS.reduce<Record<AiProvider, AiCredentialSummary>>(
      (accumulator, provider) => {
        accumulator[provider] = byProvider.get(provider) ?? {
          provider,
          has_key: false,
          key_hint: null,
          updated_at: null,
        };
        return accumulator;
      },
      {} as Record<AiProvider, AiCredentialSummary>
    );
  }, [credentials]);

  const builtInSkillSlugs = useMemo(() => new Set(DEFAULT_AI_SKILLS.map(skill => skill.slug)), []);

  const loadCatalog = useCallback(async () => {
    catalogRequest.current?.abort();
    if (!session?.access_token) {
      catalogRequest.current = null;
      setCredentials([]);
      setModels([]);
      setIsCatalogLoading(false);
      return;
    }

    const request = new AbortController();
    catalogRequest.current = request;
    setIsCatalogLoading(true);

    try {
      const response = await fetch('/api/ai/catalog', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        signal: request.signal,
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const payload = (await response.json()) as AiCatalogResponse;
      if (request.signal.aborted) return;
      setCredentials(payload.credentials ?? []);
      setModels(payload.models ?? []);
      toast.dismiss(CATALOG_ERROR_TOAST_ID);
    } catch (error) {
      if (request.signal.aborted) return;
      console.error('Failed to load AI settings catalog:', error);
      toast.error(translateText('generated.inline.1179_failed_to_load_ai_settings_809836c9'), {
        id: CATALOG_ERROR_TOAST_ID,
      });
    } finally {
      if (catalogRequest.current === request) {
        catalogRequest.current = null;
        setIsCatalogLoading(false);
      }
    }
  }, [session?.access_token]);

  useEffect(() => {
    setSavingProvider(null);
    setDeletingProvider(null);
    void loadCatalog();
    return () => {
      catalogRequest.current?.abort();
      catalogRequest.current = null;
      credentialRequest.current?.abort();
      credentialRequest.current = null;
    };
  }, [loadCatalog]);

  const updateProviderInput = useCallback((provider: AiProvider, value: string) => {
    setProviderInputs(currentInputs => ({
      ...currentInputs,
      [provider]: value,
    }));
  }, []);

  const beginCredentialMutation = useCallback(() => {
    // Each mutation returns a snapshot of all providers and available models.
    if (credentialRequest.current) return null;

    catalogRequest.current?.abort();
    catalogRequest.current = null;
    setIsCatalogLoading(false);

    const request = new AbortController();
    credentialRequest.current = request;
    return request;
  }, []);

  const saveCredential = useCallback(
    async (provider: AiProvider) => {
      if (!session?.access_token) {
        toast.error(t('features.messages.ai.sessionMissing'));
        return;
      }

      const apiKey = providerInputs[provider]?.trim();
      if (!apiKey) {
        toast.error(t('pages.user.ai.credentials.validation'));
        return;
      }

      const request = beginCredentialMutation();
      if (!request) return;
      setSavingProvider(provider);

      try {
        const response = await fetch('/api/ai/credentials', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ provider, apiKey }),
          signal: request.signal,
        });

        if (!response.ok) {
          throw new Error(await response.text());
        }

        const payload = (await response.json()) as AiCatalogResponse;
        if (request.signal.aborted) return;
        setCredentials(payload.credentials ?? []);
        setModels(payload.models ?? []);
        updateProviderInput(provider, '');
        toast.success(t('pages.user.ai.credentials.saved'));
      } catch (error) {
        if (request.signal.aborted) return;
        console.error(`Failed to save ${provider} credential:`, error);
        toast.error(t('pages.user.ai.credentials.saveFailed'));
      } finally {
        if (credentialRequest.current === request) {
          credentialRequest.current = null;
          setSavingProvider(null);
        }
      }
    },
    [beginCredentialMutation, providerInputs, session?.access_token, t, updateProviderInput]
  );

  const deleteCredential = useCallback(
    async (provider: AiProvider) => {
      if (!session?.access_token) {
        toast.error(t('features.messages.ai.sessionMissing'));
        return;
      }

      const request = beginCredentialMutation();
      if (!request) return;
      setDeletingProvider(provider);

      try {
        const response = await fetch('/api/ai/credentials', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ provider }),
          signal: request.signal,
        });

        if (!response.ok) {
          throw new Error(await response.text());
        }

        const payload = (await response.json()) as AiCatalogResponse;
        if (request.signal.aborted) return;
        setCredentials(payload.credentials ?? []);
        setModels(payload.models ?? []);
        updateProviderInput(provider, '');
        toast.success(t('pages.user.ai.credentials.deleted'));
      } catch (error) {
        if (request.signal.aborted) return;
        console.error(`Failed to delete ${provider} credential:`, error);
        toast.error(t('pages.user.ai.credentials.deleteFailed'));
      } finally {
        if (credentialRequest.current === request) {
          credentialRequest.current = null;
          setDeletingProvider(null);
        }
      }
    },
    [beginCredentialMutation, session?.access_token, t, updateProviderInput]
  );

  const builtInSkillBySlug = useMemo(
    () => new Map(DEFAULT_AI_SKILLS.map(skill => [skill.slug, skill])),
    []
  );

  const builtInToolByName = useMemo(
    () => new Map(DEFAULT_AI_TOOLS.map(tool => [tool.name, tool])),
    []
  );

  const skillFormErrors = useMemo<SkillFormErrors>(() => {
    const name = skillForm.name.trim();
    const rawSlug = skillForm.slug.trim();
    const resolvedSlug = editingBuiltInSlug || rawSlug || slugifySkillName(name);
    const aliases = skillForm.aliases
      .split(',')
      .map(alias => alias.trim())
      .filter(Boolean);

    const nameError = name ? null : t('pages.user.ai.skills.validationName');
    const slugTaken =
      (!editingBuiltInSlug && builtInSkillSlugs.has(resolvedSlug)) ||
      skills.some(skill => skill.slug === resolvedSlug && skill.id !== editingSkillId);
    const slugError = slugTaken
      ? t('pages.user.ai.skills.slugExists')
      : !resolvedSlug
        ? t('pages.user.ai.skills.validationSlug')
        : SKILL_SLUG_PATTERN.test(resolvedSlug)
          ? null
          : t('pages.user.ai.skills.validationSlugPattern');
    const aliasesError = aliases.every(alias => SKILL_SLUG_PATTERN.test(alias))
      ? null
      : t('pages.user.ai.skills.validationAliasPattern');
    const systemPromptError = skillForm.systemPrompt.trim()
      ? null
      : t('pages.user.ai.skills.validationPrompt');

    return {
      name: nameError,
      slug: slugError,
      aliases: aliasesError,
      systemPrompt: systemPromptError,
    };
  }, [builtInSkillSlugs, editingBuiltInSlug, editingSkillId, skillForm, skills, t]);

  const isSkillFormValid = useMemo(
    () => Object.values(skillFormErrors).every(error => !error),
    [skillFormErrors]
  );

  const visibleSkillFormErrors = useMemo<SkillFormErrors>(
    () => ({
      name: hasAttemptedSkillSubmit || skillFormTouched.name ? skillFormErrors.name : null,
      slug: hasAttemptedSkillSubmit || skillFormTouched.slug ? skillFormErrors.slug : null,
      aliases: hasAttemptedSkillSubmit || skillFormTouched.aliases ? skillFormErrors.aliases : null,
      systemPrompt:
        hasAttemptedSkillSubmit || skillFormTouched.systemPrompt
          ? skillFormErrors.systemPrompt
          : null,
    }),
    [hasAttemptedSkillSubmit, skillFormErrors, skillFormTouched]
  );

  const resetSkillFormValidationState = useCallback(() => {
    setSkillFormTouched(EMPTY_SKILL_FORM_TOUCHED);
    setHasAttemptedSkillSubmit(false);
  }, []);

  const touchSkillField = useCallback((field: SkillFormField) => {
    setSkillFormTouched(currentTouched => {
      if (currentTouched[field]) {
        return currentTouched;
      }

      return {
        ...currentTouched,
        [field]: true,
      };
    });
  }, []);

  const startCreateSkill = useCallback(() => {
    resetSkillFormValidationState();
    setIsSkillDialogOpen(true);
    setEditingSkillId(null);
    setEditingBuiltInSlug(null);
    setSkillForm(EMPTY_SKILL_FORM);
  }, [resetSkillFormValidationState]);

  const startEditSkill = useCallback(
    (skillId: string) => {
      const skill = skills.find(currentSkill => currentSkill.id === skillId);
      if (!skill) {
        return;
      }

      resetSkillFormValidationState();
      setEditingSkillId(skillId);
      setEditingBuiltInSlug(null);
      setIsSkillDialogOpen(true);
      setSkillForm({
        name: skill.name,
        slug: skill.slug,
        aliases: skill.aliases ?? '',
        systemPrompt: skill.system_prompt ?? '',
      });
    },
    [resetSkillFormValidationState, skills]
  );

  const startEditBuiltInSkill = useCallback(
    (skillSlug: string) => {
      const builtInSkill = builtInSkillBySlug.get(skillSlug);
      if (!builtInSkill) {
        return;
      }

      const customOverride = skills.find(skill => skill.slug === skillSlug) ?? null;

      resetSkillFormValidationState();
      setIsSkillDialogOpen(true);
      setEditingBuiltInSlug(skillSlug);
      setEditingSkillId(customOverride?.id ?? null);
      setSkillForm({
        name: customOverride?.name ?? builtInSkill.name,
        slug: builtInSkill.slug,
        aliases: customOverride?.aliases ?? builtInSkill.aliases.join(','),
        systemPrompt: customOverride?.system_prompt ?? builtInSkill.systemPrompt,
      });
    },
    [builtInSkillBySlug, resetSkillFormValidationState, skills]
  );

  const cancelSkillEdit = useCallback(() => {
    resetSkillFormValidationState();
    setIsSkillDialogOpen(false);
    setEditingSkillId(null);
    setEditingBuiltInSlug(null);
    setSkillForm(EMPTY_SKILL_FORM);
  }, [resetSkillFormValidationState]);

  const updateSkillForm = useCallback(
    <K extends keyof SkillFormState>(field: K, value: SkillFormState[K]) => {
      setSkillForm(currentForm => ({
        ...currentForm,
        [field]: value,
      }));
    },
    []
  );

  const saveSkill = useCallback(async () => {
    if (isSavingSkill) return;
    setHasAttemptedSkillSubmit(true);

    const name = skillForm.name.trim();
    const slug = (editingBuiltInSlug || skillForm.slug.trim() || slugifySkillName(name)).trim();
    const systemPrompt = skillForm.systemPrompt.trim();

    if (!isSkillFormValid || !name || !slug || !systemPrompt) {
      const fieldError = name && slug && systemPrompt ? skillFormErrors.slug : null;
      toast.error(fieldError ?? t('pages.user.ai.skills.validation'));
      return;
    }

    const skill = { slug, name, aliases: skillForm.aliases, system_prompt: systemPrompt };
    setIsSavingSkill(true);
    try {
      const result = editingSkillId
        ? aiActions.updateSkill({ ...skill, id: editingSkillId })
        : aiActions.createSkill(skill);
      await Promise.all([waitForClientApply(result), serverConfirmed(result)]);
      cancelSkillEdit();
    } catch (error) {
      console.error('Failed to save AI skill:', error);
      if (editingSkillId) {
        toast.error(t('common.workspace.saveFailed'));
      }
    } finally {
      setIsSavingSkill(false);
    }
  }, [
    aiActions,
    cancelSkillEdit,
    editingBuiltInSlug,
    editingSkillId,
    isSavingSkill,
    isSkillFormValid,
    skillForm,
    skillFormErrors.slug,
    t,
  ]);

  const deleteSkill = useCallback(
    async (skillId: string) => {
      if (isDeletingSkill) return false;
      setIsDeletingSkill(true);
      try {
        const result = aiActions.deleteSkill(skillId);
        await Promise.all([waitForClientApply(result), serverConfirmed(result)]);
        if (editingSkillId === skillId) cancelSkillEdit();
        return true;
      } catch (error) {
        console.error('Failed to delete AI skill:', error);
        toast.error(t('pages.user.ai.skills.deleteFailed'));
        return false;
      } finally {
        setIsDeletingSkill(false);
      }
    },
    [aiActions, cancelSkillEdit, editingSkillId, isDeletingSkill, t]
  );

  const requestDeleteSkill = useCallback(
    (skillId: string) => {
      const skill = skills.find(currentSkill => currentSkill.id === skillId);
      if (!skill) {
        return;
      }

      setPendingSkillDeletion({
        id: skill.id,
        name: skill.name,
      });
    },
    [skills]
  );

  const cancelDeleteSkill = useCallback(() => {
    setPendingSkillDeletion(null);
  }, []);

  const confirmDeleteSkill = useCallback(async () => {
    if (pendingSkillDeletion && (await deleteSkill(pendingSkillDeletion.id))) {
      setPendingSkillDeletion(null);
    }
  }, [deleteSkill, pendingSkillDeletion]);

  const toggleCustomSkillEnabled = useCallback(
    (skillId: string, enabled: boolean) => {
      const skill = skills.find(currentSkill => currentSkill.id === skillId);
      if (!skill) {
        return;
      }

      aiActions.updateSkill({
        id: skill.id,
        slug: skill.slug,
        name: skill.name,
        aliases: skill.aliases ?? '',
        system_prompt: skill.system_prompt,
        enabled,
      });
    },
    [aiActions, skills]
  );

  const toggleBuiltInSkillEnabled = useCallback(
    (skillSlug: string, enabled: boolean) => {
      const builtInSkill = builtInSkillBySlug.get(skillSlug);
      if (!builtInSkill) {
        return;
      }

      const customOverride = skills.find(skill => skill.slug === skillSlug) ?? null;

      if (customOverride) {
        aiActions.updateSkill({
          id: customOverride.id,
          slug: customOverride.slug,
          name: customOverride.name,
          aliases: customOverride.aliases ?? '',
          system_prompt: customOverride.system_prompt,
          enabled,
        });
        return;
      }

      if (enabled) {
        return;
      }

      aiActions.createSkill({
        slug: builtInSkill.slug,
        name: builtInSkill.name,
        aliases: builtInSkill.aliases.join(','),
        system_prompt: builtInSkill.systemPrompt,
        enabled: false,
      });
    },
    [aiActions, builtInSkillBySlug, skills]
  );

  const toggleBuiltInToolEnabled = useCallback(
    (toolName: AiToolName, enabled: boolean) => {
      const builtInTool = builtInToolByName.get(toolName);
      if (!builtInTool) {
        return;
      }

      const toolOverride = tools.find(tool => tool.tool_name === toolName) ?? null;

      if (toolOverride) {
        aiActions.updateTool({
          id: toolOverride.id,
          tool_name: toolName,
          enabled,
        });
        return;
      }

      if (enabled) {
        return;
      }

      aiActions.createTool({
        tool_name: builtInTool.name,
        enabled: false,
      });
    },
    [aiActions, builtInToolByName, tools]
  );

  return {
    builtInTools: DEFAULT_AI_TOOLS,
    builtInSkills: DEFAULT_AI_SKILLS,
    skills,
    tools,
    models,
    credentialsByProvider,
    providerInputs,
    updateProviderInput,
    loadCatalog,
    saveCredential,
    deleteCredential,
    isCatalogLoading,
    savingProvider,
    deletingProvider,
    isSkillDialogOpen,
    isSavingSkill,
    setIsSkillDialogOpen,
    editingSkillId,
    editingBuiltInSlug,
    skillForm,
    skillFormErrors,
    visibleSkillFormErrors,
    skillFormTouched,
    hasAttemptedSkillSubmit,
    isSkillFormValid,
    touchSkillField,
    updateSkillForm,
    startCreateSkill,
    startEditBuiltInSkill,
    startEditSkill,
    cancelSkillEdit,
    saveSkill,
    deleteSkill,
    pendingSkillDeletion,
    isDeletingSkill,
    requestDeleteSkill,
    cancelDeleteSkill,
    confirmDeleteSkill,
    toggleBuiltInToolEnabled,
    toggleBuiltInSkillEnabled,
    toggleCustomSkillEnabled,
  };
}
