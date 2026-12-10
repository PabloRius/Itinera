import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, T } from '@/ui/primitives';
import { color, radius, space } from '@/ui/theme';

/** Nombre y nota de un sitio pendiente. */
export function WishForm({
  initialTitle,
  initialNote,
  titlePlaceholder,
  busy,
  onSave,
  onCancel,
}: {
  initialTitle: string;
  initialNote: string;
  titlePlaceholder?: string;
  busy?: boolean;
  onSave: (title: string, note: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [note, setNote] = useState(initialNote);
  const finalTitle = title.trim() || titlePlaceholder?.trim() || '';
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <T v="label">Nombre</T>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder={titlePlaceholder || 'Por ejemplo: Laguna de la Encanyissada'}
          placeholderTextColor={color.inkFaint}
          maxLength={120}
        />
      </View>
      <View style={{ gap: space.xs }}>
        <T v="label">Nota (opcional)</T>
        <TextInput
          style={[styles.input, styles.note]}
          value={note}
          onChangeText={setNote}
          placeholder="Por qué queréis ir, cuándo, con quién…"
          placeholderTextColor={color.inkFaint}
          multiline
          maxLength={2000}
        />
      </View>
      <View style={styles.actions}>
        <Button label="Guardar" busy={busy} disabled={!finalTitle} onPress={() => onSave(finalTitle, note)} />
        <Button label="Cancelar" kind="quiet" onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    fontSize: 17,
    color: color.ink,
  },
  note: { minHeight: 80, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
