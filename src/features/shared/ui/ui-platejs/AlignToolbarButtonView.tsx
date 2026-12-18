import type { DropdownMenuProps } from '@radix-ui/react-dropdown-menu';
import { AlignCenterIcon, AlignJustifyIcon, AlignLeftIcon, AlignRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/features/shared/ui/ui/dropdown-menu.tsx';
import { ToolbarButton } from '@/features/shared/ui/layout';

const items = [
  {
    icon: AlignLeftIcon,
    value: 'left',
    labelKey: 'plateJs.blockContextMenu.alignLeft',
  },
  {
    icon: AlignCenterIcon,
    value: 'center',
    labelKey: 'plateJs.blockContextMenu.alignCenter',
  },
  {
    icon: AlignRightIcon,
    value: 'right',
    labelKey: 'plateJs.blockContextMenu.alignRight',
  },
  {
    icon: AlignJustifyIcon,
    value: 'justify',
    labelKey: 'plateJs.blockContextMenu.alignJustify',
  },
] as const;

interface AlignToolbarButtonViewProps {
  dropdownProps: DropdownMenuProps;
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onValueChange: (value: string) => void;
}

export function AlignToolbarButtonView({
  dropdownProps,
  label,
  open,
  onOpenChange,
  value,
  onValueChange,
}: AlignToolbarButtonViewProps) {
  const { t } = useTranslation();
  const IconValue = items.find(item => item.value === value)?.icon ?? AlignLeftIcon;

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange} modal={false} {...dropdownProps}>
      <DropdownMenuTrigger asChild>
        <ToolbarButton pressed={open} tooltip={label} isDropdown>
          <IconValue />
        </ToolbarButton>
      </DropdownMenuTrigger>

      <DropdownMenuContent className="min-w-0" align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
          {items.map(({ icon: Icon, value: itemValue, labelKey }) => {
            const optionLabel = t(labelKey);
            return (
              <DropdownMenuRadioItem
                key={itemValue}
                aria-label={optionLabel}
                className="data-[state=checked]:bg-success data-[state=checked]:text-success-foreground pl-2 *:first:[span]:hidden"
                data-action-id="shared.align-toolbar-button-view.activate.dropdown-menu-radio-item"
                textValue={optionLabel}
                value={itemValue}
              >
                <Icon />
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
