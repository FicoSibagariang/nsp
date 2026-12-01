import { VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import type { SelectorProps } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { FormLabel } from './FormLabel';
import { FormFieldError } from './FormFieldError';

export type SelectFieldProps = Omit<SelectorProps, 'label'> & {
  label: string;
  error?: string;
  required?: boolean;
  description?: string;
};

/**
 * Reusable select field with label, Astryx Selector, description, and error display.
 * Matches FormField conventions.
 */
export function SelectField({
  label,
  error,
  required,
  description,
  ...selectorProps
}: SelectFieldProps) {
  return (
    <VStack gap={1}>
      <FormLabel required={required}>{label}</FormLabel>
      <Selector
        label={label}
        isLabelHidden
        status={error ? { type: 'error' } : selectorProps.status}
        {...(selectorProps as any)}
      />
      {description && !error && (
        <Text type="supporting" color="secondary">
          {description}
        </Text>
      )}
      {error && <FormFieldError>{error}</FormFieldError>}
    </VStack>
  );
}
