-- Personal app themes only. Project templates use their own preset list.
DO $app_themes$
DECLARE
  item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('00000000-0000-4000-8000-000000000008'::uuid,'10000000-0000-4000-8000-000000000008'::uuid,'white','White',
      '{"background":"#FFFFFF","foreground":"#030303","card":"#FFFFFF","cardForeground":"#030303","primary":"#141414","primaryForeground":"#FFFFFF","secondary":"#F6F6F6","secondaryForeground":"#030303","muted":"#F6F6F6","mutedForeground":"#6B7079","accent":"#F6F6F6","accentForeground":"#030303","border":"#E7E7E7","input":"#E7E7E7","ring":"#505760","brand":"#141414","highlight":"#505760","success":"#315C37","successForeground":"#FFFFFF","destructive":"#9A3D34","destructiveForeground":"#FFFFFF","charts":["#2F6F8F","#4F7D5A","#9F7500","#7B4E83","#B86446"]}'::jsonb,
      '{"background":"#080808","foreground":"#FFFFFF","card":"#151515","cardForeground":"#FFFFFF","primary":"#F5F5F5","primaryForeground":"#101010","secondary":"#191919","secondaryForeground":"#FFFFFF","muted":"#191919","mutedForeground":"#B1B5BC","accent":"#191919","accentForeground":"#FFFFFF","border":"#313131","input":"#313131","ring":"#C3C7CF","brand":"#F5F5F5","highlight":"#C3C7CF","success":"#A8C99E","successForeground":"#07110E","destructive":"#D59088","destructiveForeground":"#190B09","charts":["#72B6D1","#8DB893","#E3B94F","#BB8EC2","#DB9175"]}'::jsonb,
      '{"sans":"inter","display":"inter","mono":"jetbrains-mono"}'::jsonb,
      '[{"id":"10000000-0000-4000-8000-000000000001","name":"Headline","font":"inter","size":72,"color":"foreground","bold":true,"italic":false,"underline":false,"lineHeight":1.05,"letterSpacing":-1,"align":"left"},{"id":"10000000-0000-4000-8000-000000000002","name":"Subheadline","font":"inter","size":42,"color":"foreground","bold":false,"italic":false,"underline":false,"lineHeight":1.15,"letterSpacing":0,"align":"left"},{"id":"10000000-0000-4000-8000-000000000003","name":"Body","font":"inter","size":28,"color":"foreground","bold":false,"italic":false,"underline":false,"lineHeight":1.4,"letterSpacing":0,"align":"left"},{"id":"10000000-0000-4000-8000-000000000004","name":"Caption","font":"inter","size":18,"color":"mutedForeground","bold":false,"italic":false,"underline":false,"lineHeight":1.3,"letterSpacing":0.2,"align":"left"}]'::jsonb),
    ('00000000-0000-4000-8000-000000000009'::uuid,'10000000-0000-4000-8000-000000000009'::uuid,'glass','Glass',
      '{"background":"#FBFBFA","foreground":"#171719","card":"#FFFFFF","cardForeground":"#171719","primary":"#202022","primaryForeground":"#FFFFFF","secondary":"#F0F0EF","secondaryForeground":"#171719","muted":"#F0F0EF","mutedForeground":"#606067","accent":"#F0F0EF","accentForeground":"#171719","border":"#E0E0DF","input":"#E0E0DF","ring":"#55465A","brand":"#202022","highlight":"#55465A","success":"#315C37","successForeground":"#FFFFFF","destructive":"#9A3D34","destructiveForeground":"#FFFFFF","charts":["#2F6F8F","#4F7D5A","#9F7500","#7B4E83","#B86446"]}'::jsonb,
      '{"background":"#141414","foreground":"#F8F8F8","card":"#1F1F20","cardForeground":"#F8F8F8","primary":"#F5F5F5","primaryForeground":"#171717","secondary":"#252525","secondaryForeground":"#F8F8F8","muted":"#252525","mutedForeground":"#B9B9BE","accent":"#252525","accentForeground":"#F8F8F8","border":"#383839","input":"#383839","ring":"#F7E7DC","brand":"#F5F5F5","highlight":"#F7E7DC","success":"#A8C99E","successForeground":"#07110E","destructive":"#D59088","destructiveForeground":"#190B09","charts":["#72B6D1","#8DB893","#E3B94F","#BB8EC2","#DB9175"]}'::jsonb,
      '{"sans":"inter","display":"inter","mono":"jetbrains-mono"}'::jsonb,
      '[{"id":"10000000-0000-4000-8000-000000000001","name":"Headline","font":"inter","size":72,"color":"foreground","bold":true,"italic":false,"underline":false,"lineHeight":1.05,"letterSpacing":-1,"align":"left"},{"id":"10000000-0000-4000-8000-000000000002","name":"Subheadline","font":"inter","size":42,"color":"foreground","bold":false,"italic":false,"underline":false,"lineHeight":1.15,"letterSpacing":0,"align":"left"},{"id":"10000000-0000-4000-8000-000000000003","name":"Body","font":"inter","size":28,"color":"foreground","bold":false,"italic":false,"underline":false,"lineHeight":1.4,"letterSpacing":0,"align":"left"},{"id":"10000000-0000-4000-8000-000000000004","name":"Caption","font":"inter","size":18,"color":"mutedForeground","bold":false,"italic":false,"underline":false,"lineHeight":1.3,"letterSpacing":0.2,"align":"left"}]'::jsonb)
  ) AS presets(id,revision,slug,name,light,dark,fonts,styles)
  LOOP
    INSERT INTO public.appearance_theme(id,slug,name,kind,description)
      VALUES(item.id,item.slug,item.name,'builtin',NULL)
      ON CONFLICT (id) DO NOTHING;
    IF NOT EXISTS (SELECT FROM public.appearance_theme
                   WHERE id=item.id AND slug=item.slug AND kind='builtin') THEN
      RAISE EXCEPTION 'Appearance theme ID already assigned: %', item.id;
    END IF;
    -- An empty rich text array is not a string for legacy preference readers.
    UPDATE public.appearance_theme SET description=NULL
      WHERE id=item.id AND description=public.plain_description_to_rich_text('');
    INSERT INTO public.appearance_theme_revision
      (id,theme_id,version,status,light_palette,dark_palette,fonts,text_styles,published_at)
      VALUES(item.revision,item.id,1,'published',item.light,item.dark,item.fonts,item.styles,now())
      ON CONFLICT (id) DO NOTHING;
    IF NOT EXISTS (SELECT FROM public.appearance_theme_revision
                   WHERE id=item.revision AND theme_id=item.id AND version=1 AND status='published') THEN
      RAISE EXCEPTION 'Invalid builtin revision: %', item.revision;
    END IF;
    UPDATE public.appearance_theme SET current_revision_id=item.revision
      WHERE id=item.id AND current_revision_id IS NULL;
  END LOOP;
END
$app_themes$;
