/* @vitest-environment jsdom */

import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAiSettingsTab } from '../useAiSettingsTab';

const mocks = vi.hoisted(() => ({
  session: null as { access_token: string } | null,
  skills: [] as any[],
  tools: [] as any[],
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastDismiss: vi.fn(),
  createSkill: vi.fn(),
  updateSkill: vi.fn(),
  deleteSkill: vi.fn(),
  createTool: vi.fn(),
  updateTool: vi.fn(),
}));

vi.mock('@/providers/auth-provider', () => ({
  useAuth: () => ({ session: mocks.session }),
}));

vi.mock('@/zero/ai/useAiState', () => ({
  useAiState: () => ({ skills: mocks.skills, tools: mocks.tools }),
}));

vi.mock('@/zero/ai/useAiActions', () => ({
  useAiActions: () => ({
    createSkill: mocks.createSkill,
    updateSkill: mocks.updateSkill,
    deleteSkill: mocks.deleteSkill,
    createTool: mocks.createTool,
    updateTool: mocks.updateTool,
  }),
}));

vi.mock('@/features/shared/hooks/use-translation', () => ({
  translate: (key: string) => key,
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/features/shared/ui/ui/sonner', () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess, dismiss: mocks.toastDismiss },
}));

function response(options: { ok?: boolean; text?: string; json?: Record<string, unknown> }) {
  return {
    ok: options.ok ?? true,
    text: vi.fn().mockResolvedValue(options.text ?? 'request failed'),
    json: vi.fn().mockResolvedValue(options.json ?? {}),
  } as unknown as Response;
}

beforeEach(() => {
  mocks.session = null;
  mocks.skills = [];
  mocks.tools = [];
  vi.clearAllMocks();
  const confirmedMutation = {
    client: Promise.resolve(),
    server: Promise.resolve({ type: 'success' }),
  };
  mocks.createSkill.mockReset().mockReturnValue(confirmedMutation);
  mocks.updateSkill.mockReset().mockReturnValue(confirmedMutation);
  mocks.deleteSkill.mockReset().mockReturnValue(confirmedMutation);
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('useAiSettingsTab', () => {
  it('ignores a failed catalog request after a newer session has loaded its catalog', async () => {
    let finishOldRequest: (response: Response) => void = () => undefined;
    mocks.session = { access_token: 'old-token' };
    vi.mocked(fetch)
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            finishOldRequest = resolve;
          })
      )
      .mockResolvedValueOnce(
        response({
          json: { models: [{ provider: 'openai', id: 'new-model', label: 'New model' }] },
        })
      );

    const { result, rerender } = renderHook(() => useAiSettingsTab());
    mocks.session = { access_token: 'new-token' };
    rerender();
    await waitFor(() =>
      expect(result.current.models.map(model => model.id)).toEqual(['new-model'])
    );

    await act(async () => finishOldRequest(response({ ok: false, text: 'old request failed' })));
    expect(result.current.isCatalogLoading).toBe(false);
    expect(result.current.models.map(model => model.id)).toEqual(['new-model']);
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it('provides credential defaults and exposes validation only after touch or submit', async () => {
    const { result } = renderHook(() => useAiSettingsTab());

    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.credentialsByProvider).toEqual({
      openrouter: { provider: 'openrouter', has_key: false, key_hint: null, updated_at: null },
      openai: { provider: 'openai', has_key: false, key_hint: null, updated_at: null },
      anthropic: { provider: 'anthropic', has_key: false, key_hint: null, updated_at: null },
    });
    expect(result.current.isSkillFormValid).toBe(false);
    expect(result.current.visibleSkillFormErrors.name).toBeNull();

    act(() => {
      result.current.touchSkillField('name');
      result.current.touchSkillField('name');
      result.current.updateSkillForm('slug', 'Bad Slug');
      result.current.updateSkillForm('aliases', 'valid,bad alias');
    });
    expect(result.current.visibleSkillFormErrors.name).toBe('pages.user.ai.skills.validationName');
    expect(result.current.skillFormErrors.slug).toBe('pages.user.ai.skills.validationSlugPattern');
    expect(result.current.skillFormErrors.aliases).toBe(
      'pages.user.ai.skills.validationAliasPattern'
    );

    await act(async () => result.current.saveSkill());
    expect(result.current.hasAttemptedSkillSubmit).toBe(true);
    expect(result.current.visibleSkillFormErrors.systemPrompt).toBe(
      'pages.user.ai.skills.validationPrompt'
    );
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.skills.validation');

    await act(async () => {
      await result.current.saveCredential('openai');
      await result.current.deleteCredential('openai');
      await result.current.loadCatalog();
    });
    expect(mocks.toastError).toHaveBeenCalledWith('features.messages.ai.sessionMissing');
  });

  it('loads, saves, and deletes credentials across success and transport failures', async () => {
    mocks.session = { access_token: 'token-1' };
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        response({
          json: {
            credentials: [
              {
                provider: 'openai',
                has_key: true,
                key_hint: 'sk-…1234',
                updated_at: 'now',
              },
            ],
            models: [{ provider: 'openai', id: 'model-1', label: 'Model' }],
          },
        })
      )
      .mockResolvedValueOnce(response({ json: { credentials: undefined, models: undefined } }))
      .mockResolvedValueOnce(response({ json: { credentials: [], models: [] } }))
      .mockResolvedValueOnce(response({ ok: false, text: 'catalog failed' }))
      .mockRejectedValueOnce(new Error('save network'))
      .mockRejectedValueOnce(new Error('delete network'));

    const { result } = renderHook(() => useAiSettingsTab());
    await waitFor(() => expect(result.current.isCatalogLoading).toBe(false));
    expect(result.current.credentialsByProvider.openai).toMatchObject({
      has_key: true,
      key_hint: 'sk-…1234',
    });
    expect(result.current.models).toHaveLength(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/ai/catalog',
      expect.objectContaining({ headers: { Authorization: 'Bearer token-1' } })
    );

    await act(async () => result.current.saveCredential('anthropic'));
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.credentials.validation');

    act(() => result.current.updateProviderInput('anthropic', '  key-value  '));
    await act(async () => result.current.saveCredential('anthropic'));
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/ai/credentials',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ provider: 'anthropic', apiKey: 'key-value' }),
      })
    );
    expect(result.current.providerInputs.anthropic).toBe('');
    expect(mocks.toastSuccess).toHaveBeenCalledWith('pages.user.ai.credentials.saved');

    await act(async () => result.current.deleteCredential('openai'));
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/ai/credentials',
      expect.objectContaining({ method: 'DELETE', body: JSON.stringify({ provider: 'openai' }) })
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith('pages.user.ai.credentials.deleted');

    await act(async () => result.current.loadCatalog());
    expect(mocks.toastError).toHaveBeenCalledWith(
      'generated.inline.1179_failed_to_load_ai_settings_809836c9',
      { id: 'ai-settings-catalog-error' }
    );

    act(() => result.current.updateProviderInput('openrouter', 'key'));
    await act(async () => result.current.saveCredential('openrouter'));
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.credentials.saveFailed');
    await act(async () => result.current.deleteCredential('openrouter'));
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.credentials.deleteFailed');

    fetchMock.mockResolvedValueOnce(response({ json: {} }));
    await act(async () => result.current.loadCatalog());
    expect(result.current.models).toEqual([]);
    expect(result.current.credentialsByProvider.openai.has_key).toBe(false);
    expect(mocks.toastDismiss).toHaveBeenCalledWith('ai-settings-catalog-error');

    act(() => result.current.updateProviderInput('openai', 'key'));
    fetchMock.mockResolvedValueOnce(response({ ok: false, text: 'save rejected' }));
    await act(async () => result.current.saveCredential('openai'));
    fetchMock.mockResolvedValueOnce(response({ ok: false, text: 'delete rejected' }));
    await act(async () => result.current.deleteCredential('openai'));
    fetchMock.mockResolvedValueOnce(response({ json: {} }));
    await act(async () => result.current.deleteCredential('anthropic'));
    expect(result.current.savingProvider).toBeNull();
    expect(result.current.deletingProvider).toBeNull();
  });

  it('creates, edits, deletes, and toggles custom and built-in skills and tools', async () => {
    mocks.skills = [
      {
        id: 'custom-1',
        slug: 'custom-skill',
        name: 'Custom Skill',
        aliases: null,
        system_prompt: 'Custom prompt',
        enabled: true,
      },
      {
        id: 'custom-empty',
        slug: 'custom-empty',
        name: 'Custom Empty',
        aliases: '',
        system_prompt: null,
        enabled: true,
      },
    ];
    const { result, rerender } = renderHook(() => useAiSettingsTab());
    const builtInSkill = result.current.builtInSkills[0];
    const builtInTool = result.current.builtInTools[0];

    act(() => {
      result.current.startEditSkill('missing');
      result.current.startEditBuiltInSkill('missing');
      result.current.requestDeleteSkill('missing');
      result.current.toggleCustomSkillEnabled('missing', false);
      result.current.toggleBuiltInSkillEnabled('missing', false);
      result.current.toggleBuiltInToolEnabled('missing' as any, false);
      result.current.confirmDeleteSkill();
    });
    expect(mocks.updateSkill).not.toHaveBeenCalled();

    act(() => result.current.startCreateSkill());
    act(() => {
      result.current.updateSkillForm('name', '  My New Skill  ');
      result.current.updateSkillForm('slug', '');
      result.current.updateSkillForm('aliases', 'first,second');
      result.current.updateSkillForm('systemPrompt', '  Do useful work  ');
    });
    expect(result.current.isSkillFormValid).toBe(true);
    await act(async () => result.current.saveSkill());
    expect(mocks.createSkill).toHaveBeenCalledWith({
      slug: 'my-new-skill',
      name: 'My New Skill',
      aliases: 'first,second',
      system_prompt: 'Do useful work',
    });
    expect(result.current.isSkillDialogOpen).toBe(false);

    act(() => result.current.startEditSkill('custom-1'));
    expect(result.current.skillForm).toMatchObject({
      name: 'Custom Skill',
      slug: 'custom-skill',
      aliases: '',
      systemPrompt: 'Custom prompt',
    });
    act(() => result.current.updateSkillForm('name', 'Updated'));
    await act(async () => result.current.saveSkill());
    expect(mocks.updateSkill).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'custom-1', name: 'Updated' })
    );

    act(() => result.current.startEditSkill('custom-empty'));
    expect(result.current.skillForm.systemPrompt).toBe('');

    act(() => result.current.startCreateSkill());
    act(() => {
      result.current.updateSkillForm('name', 'Duplicate custom');
      result.current.updateSkillForm('slug', 'custom-skill');
      result.current.updateSkillForm('systemPrompt', 'Prompt');
    });
    await act(async () => result.current.saveSkill());
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.skills.slugExists');

    act(() => result.current.startCreateSkill());
    act(() => {
      result.current.updateSkillForm('name', builtInSkill.name);
      result.current.updateSkillForm('slug', builtInSkill.slug);
      result.current.updateSkillForm('systemPrompt', 'Prompt');
    });
    await act(async () => result.current.saveSkill());
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.skills.slugExists');

    act(() => result.current.startEditBuiltInSkill(builtInSkill.slug));
    expect(result.current.editingBuiltInSlug).toBe(builtInSkill.slug);
    await act(async () => result.current.saveSkill());
    expect(mocks.createSkill).toHaveBeenCalledWith(
      expect.objectContaining({ slug: builtInSkill.slug })
    );

    act(() => result.current.toggleBuiltInSkillEnabled(builtInSkill.slug, true));
    expect(mocks.createSkill).toHaveBeenCalledTimes(2);
    act(() => result.current.toggleBuiltInSkillEnabled(builtInSkill.slug, false));
    expect(mocks.createSkill).toHaveBeenLastCalledWith(
      expect.objectContaining({ slug: builtInSkill.slug, enabled: false })
    );
    act(() => result.current.toggleBuiltInToolEnabled(builtInTool.name, true));
    expect(mocks.createTool).not.toHaveBeenCalled();
    act(() => result.current.toggleBuiltInToolEnabled(builtInTool.name, false));
    expect(mocks.createTool).toHaveBeenCalledWith({ tool_name: builtInTool.name, enabled: false });

    act(() => result.current.toggleCustomSkillEnabled('custom-1', false));
    expect(mocks.updateSkill).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'custom-1', enabled: false, aliases: '' })
    );

    mocks.skills = [
      ...mocks.skills,
      {
        id: 'override-1',
        slug: builtInSkill.slug,
        name: 'Override',
        aliases: null,
        system_prompt: 'Override prompt',
      },
    ];
    mocks.tools = [{ id: 'tool-override', tool_name: builtInTool.name, enabled: false }];
    rerender();
    act(() => result.current.startEditBuiltInSkill(builtInSkill.slug));
    expect(result.current.editingSkillId).toBe('override-1');
    act(() => result.current.toggleBuiltInSkillEnabled(builtInSkill.slug, true));
    expect(mocks.updateSkill).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'override-1', enabled: true, aliases: '' })
    );
    act(() => result.current.toggleBuiltInToolEnabled(builtInTool.name, true));
    expect(mocks.updateTool).toHaveBeenCalledWith({
      id: 'tool-override',
      tool_name: builtInTool.name,
      enabled: true,
    });

    act(() => result.current.requestDeleteSkill('custom-1'));
    expect(result.current.pendingSkillDeletion).toEqual({
      id: 'custom-1',
      name: 'Custom Skill',
    });
    act(() => result.current.cancelDeleteSkill());
    expect(result.current.pendingSkillDeletion).toBeNull();
    act(() => result.current.requestDeleteSkill('custom-1'));
    await act(async () => result.current.confirmDeleteSkill());
    expect(mocks.deleteSkill).toHaveBeenCalledWith('custom-1');
    expect(result.current.pendingSkillDeletion).toBeNull();

    act(() => result.current.startEditSkill('custom-1'));
    await act(async () => result.current.deleteSkill('custom-1'));
    expect(result.current.isSkillDialogOpen).toBe(false);
    act(() => result.current.cancelSkillEdit());
  });

  it('reports a reserved built-in slug on the field when editing a custom skill', async () => {
    mocks.skills = [
      {
        id: 'my-skill',
        slug: 'my-skill',
        name: 'My skill',
        aliases: '',
        system_prompt: 'Summarize meeting notes.',
      },
    ];
    const { result } = renderHook(() => useAiSettingsTab());

    act(() => result.current.startEditSkill('my-skill'));
    act(() => {
      result.current.touchSkillField('slug');
      result.current.updateSkillForm('slug', result.current.builtInSkills[0].slug);
    });
    expect(result.current.visibleSkillFormErrors.slug).toBe('pages.user.ai.skills.slugExists');
    expect(result.current.isSkillFormValid).toBe(false);
    await act(() => result.current.saveSkill());
    expect(mocks.updateSkill).not.toHaveBeenCalled();
    expect(result.current.isSkillDialogOpen).toBe(true);
  });

  it('waits for the pending credential mutation before starting another', async () => {
    mocks.session = { access_token: 'fixture-token' };
    let finishSave!: (value: Response) => void;
    const pending = new Promise<Response>(resolve => {
      finishSave = resolve;
    });
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(response({ json: { credentials: [], models: [] } }));
    const { result } = renderHook(() => useAiSettingsTab());
    await waitFor(() => expect(result.current.isCatalogLoading).toBe(false));
    act(() => result.current.updateProviderInput('openai', 'fixture-value'));

    fetchMock.mockReturnValueOnce(pending);
    let saving: Promise<void> | undefined;
    act(() => {
      saving = result.current.saveCredential('openai');
    });
    await act(() => result.current.deleteCredential('openai'));
    await act(() => result.current.saveCredential('openai'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.savingProvider).toBe('openai');
    expect(result.current.deletingProvider).toBeNull();

    await act(async () => {
      finishSave(response({ json: { credentials: [], models: [] } }));
      await saving;
    });
    await act(() => result.current.deleteCredential('openai'));
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/ai/credentials',
      expect.objectContaining({
        method: 'DELETE',
      })
    );
  });

  it('does not replace a saved credential with an older catalog response', async () => {
    mocks.session = { access_token: 'fixture-token' };
    let finishCatalog!: (value: Response) => void;
    const pending = new Promise<Response>(resolve => {
      finishCatalog = resolve;
    });
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockReturnValueOnce(pending).mockResolvedValueOnce(
      response({
        json: { credentials: [{ provider: 'openai', has_key: true, key_hint: '••••test' }] },
      })
    );
    const { result } = renderHook(() => useAiSettingsTab());
    act(() => result.current.updateProviderInput('openai', 'fixture-value'));

    await act(() => result.current.saveCredential('openai'));
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(result.current.isCatalogLoading).toBe(false);
    await act(async () => finishCatalog(response({ json: { credentials: [] } })));
    expect(result.current.credentialsByProvider.openai).toMatchObject({
      has_key: true,
      key_hint: '••••test',
    });
  });

  it('retains the skill draft after a rejected mutation and closes after a confirmed retry', async () => {
    const { result } = renderHook(() => useAiSettingsTab());
    interface RejectedSkillSave {
      type: 'error';
      error: { type: string; message: string };
    }
    let rejectSave!: (result: RejectedSkillSave) => void;
    const server = new Promise<RejectedSkillSave>(resolve => {
      rejectSave = resolve;
    });
    mocks.createSkill.mockReturnValueOnce({
      client: Promise.resolve(),
      server,
    });
    act(() => result.current.startCreateSkill());
    act(() => {
      result.current.updateSkillForm('name', 'Recoverable draft');
      result.current.updateSkillForm('aliases', 'recoverable');
      result.current.updateSkillForm('systemPrompt', 'Keep this draft when saving fails');
    });
    let firstSave: Promise<void> | undefined;
    act(() => {
      firstSave = result.current.saveSkill();
    });
    expect(result.current.isSavingSkill).toBe(true);
    expect(result.current.isSkillDialogOpen).toBe(true);
    await act(async () => result.current.saveSkill());
    expect(mocks.createSkill).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectSave({ type: 'error', error: { type: 'app', message: 'Save rejected' } });
      await firstSave;
    });
    expect(result.current.isSavingSkill).toBe(false);
    expect(result.current.isSkillDialogOpen).toBe(true);
    expect(result.current.skillForm).toMatchObject({
      name: 'Recoverable draft',
      aliases: 'recoverable',
      systemPrompt: 'Keep this draft when saving fails',
    });

    await act(async () => result.current.saveSkill());
    expect(mocks.createSkill).toHaveBeenCalledTimes(2);
    expect(result.current.isSkillDialogOpen).toBe(false);
  });

  it('keeps the confirmation available after deleting a skill is rejected', async () => {
    mocks.skills = [{ id: 'skill-to-delete', name: 'Keep until confirmed' }];
    mocks.deleteSkill.mockReturnValueOnce({
      client: Promise.resolve(),
      server: Promise.resolve({
        type: 'error',
        error: { type: 'app', message: 'Delete rejected' },
      }),
    });
    const { result } = renderHook(() => useAiSettingsTab());

    act(() => result.current.requestDeleteSkill('skill-to-delete'));
    await act(async () => result.current.confirmDeleteSkill());
    expect(result.current.pendingSkillDeletion).toEqual({
      id: 'skill-to-delete',
      name: 'Keep until confirmed',
    });
    expect(result.current.isDeletingSkill).toBe(false);
    expect(mocks.toastError).toHaveBeenCalledWith('pages.user.ai.skills.deleteFailed');

    await act(async () => result.current.confirmDeleteSkill());
    expect(mocks.deleteSkill).toHaveBeenCalledTimes(2);
    expect(result.current.pendingSkillDeletion).toBeNull();
  });
});
