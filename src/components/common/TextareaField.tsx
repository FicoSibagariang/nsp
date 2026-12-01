import { VStack } from '@astryxdesign/core/Layout';
import { TextArea } from '@astryxdesign/core/TextArea';
import type { TextAreaProps } from '@astryxdesign/core/TextArea';
import { Text } from '@astryxdesign/core/Text';
import { FormLabel } from './FormLabel';
import { FormFieldError } from './FormFieldError';

export interface TextareaFieldProps extends Omit<TextAreaProps, 'label'> {
  label: string;
  error?: string;
  required?: boolean;
  description?: string;
}

/**
 * Reusable textarea field with label, Astryx TextArea, description, and error display.
 * Matches FormField conventions.
 */
export function TextareaField({
  label,
  error,
  required,
  description,
  ...textAreaProps
}: TextareaFieldProps) {
  return (
    <VStack gap={1}>
      <FormLabel required={required}>{label}</FormLabel>
      <TextArea
        label={label}
        isLabelHidden
        status={error ? { type: 'error' } : textAreaProps.status}
        {...textAreaProps}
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
