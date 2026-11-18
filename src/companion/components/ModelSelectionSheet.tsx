import React, {useEffect} from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {observer} from 'mobx-react';
import {companionColors} from '../theme/colors';
import {
  CURATED_MODELS,
  CuratedModelId,
  CuratedModelEntry,
  getModelPairDownloadStatus,
} from '../models/curatedModels';
import {modelStore} from '../../store/ModelStore';
import {
  checkAndRecordPairVerification,
  modelVerificationRegistry,
} from '../models/modelVerification';

interface ModelSelectionSheetProps {
  visible: boolean;
  selectedModelId: CuratedModelId;
  isSwitchingModel?: boolean;
  onSelectModel: (id: CuratedModelId) => void;
  onDownloadModel: (id: CuratedModelId) => void;
  onClose: () => void;
}

export const ModelSelectionSheet: React.FC<ModelSelectionSheetProps> = observer(
  ({
    visible,
    selectedModelId,
    isSwitchingModel = false,
    onSelectModel,
    onDownloadModel,
    onClose,
  }) => {
    const storeModels = modelStore.models;
    const pairDownloadState = CURATED_MODELS.map(entry =>
      [
        entry.id,
        Boolean(storeModels.find(m => m.id === entry.modelKey)?.isDownloaded),
        Boolean(
          storeModels.find(m => m.id === entry.projectorKey)?.isDownloaded,
        ),
      ].join(':'),
    ).join('|');

    useEffect(() => {
      if (!visible) return;
      CURATED_MODELS.forEach(entry => {
        checkAndRecordPairVerification(entry, storeModels).catch(() => {});
      });
    }, [visible, storeModels, pairDownloadState]);

    const renderModelCard = (entry: CuratedModelEntry) => {
      const isSelected = selectedModelId === entry.id;
      const downloadStatus = getModelPairDownloadStatus(entry, storeModels);
      const isReady = downloadStatus.isReady;
      const isDownloading = downloadStatus.isDownloading;
      const verificationError = modelVerificationRegistry.getPairError(
        entry.id,
      );

      return (
        <View
          key={entry.id}
          style={[styles.modelCard, isSelected && styles.modelCardActive]}>
          <View style={styles.cardHeader}>
            <View style={styles.titleContainer}>
              <Text style={styles.modelName}>{entry.name}</Text>
              <Text style={styles.repoText}>{entry.repo}</Text>
            </View>
            <View
              style={[
                styles.badge,
                entry.isDefault ? styles.defaultBadge : styles.previewBadge,
              ]}>
              <Text
                style={[
                  styles.badgeText,
                  entry.isDefault
                    ? styles.defaultBadgeText
                    : styles.previewBadgeText,
                ]}>
                {entry.isDefault ? 'Standard' : 'Preview'}
              </Text>
            </View>
          </View>

          <Text style={styles.descriptionText}>{entry.cardDescription}</Text>

          {entry.experimentalNotice && (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{entry.experimentalNotice}</Text>
            </View>
          )}

          <View style={styles.specsRow}>
            <Text style={styles.specItem}>
              Pair Size: ~{Math.round(entry.totalSizeBytes / 1024 / 1024)} MB
            </Text>
            <Text style={styles.specDivider}>•</Text>
            <Text style={styles.specItem}>License: {entry.license}</Text>
            <Text style={styles.specDivider}>•</Text>
            <Text style={styles.specItem}>Still-frame sampling</Text>
          </View>

          <View style={styles.actionContainer}>
            {isSelected ? (
              <View style={styles.inUsePill}>
                <Text style={styles.inUseText}>✓ Currently in use</Text>
              </View>
            ) : isReady ? (
              <TouchableOpacity
                style={[
                  styles.selectButton,
                  isSwitchingModel && styles.buttonDisabled,
                ]}
                disabled={isSwitchingModel}
                onPress={() => onSelectModel(entry.id)}
                accessibilityRole="button"
                accessibilityLabel={`Select ${entry.name}`}>
                {isSwitchingModel ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.selectButtonText}>Switch to Model</Text>
                )}
              </TouchableOpacity>
            ) : isDownloading ? (
              <View style={styles.downloadingContainer}>
                <ActivityIndicator
                  size="small"
                  color={companionColors.primary}
                />
                <Text style={styles.downloadingText}>
                  Downloading pair ({downloadStatus.progressPercent}%)
                </Text>
              </View>
            ) : verificationError ? (
              <View style={styles.errorActionContainer}>
                <Text style={styles.verificationErrorText}>
                  Integrity error: {verificationError}
                </Text>
                <TouchableOpacity
                  style={styles.downloadButton}
                  onPress={() => onDownloadModel(entry.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Re-download ${entry.name}`}>
                  <Text style={styles.downloadButtonText}>
                    Re-download Pair (~
                    {Math.round(entry.totalSizeBytes / 1024 / 1024)} MB)
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.downloadButton}
                onPress={() => onDownloadModel(entry.id)}
                accessibilityRole="button"
                accessibilityLabel={`Download ${entry.name}`}>
                <Text style={styles.downloadButtonText}>
                  Download Pair (~
                  {Math.round(entry.totalSizeBytes / 1024 / 1024)} MB)
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      );
    };

    return (
      <Modal
        visible={visible}
        animationType="slide"
        transparent={true}
        onRequestClose={onClose}>
        <View style={styles.modalOverlay}>
          <SafeAreaView
            edges={['bottom', 'left', 'right']}
            style={styles.sheetContainer}>
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.title}>Curated Vision Models</Text>
              <TouchableOpacity
                style={styles.closeButton}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close model sheet">
                <Text style={styles.closeButtonText}>Done</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.content}
              contentContainerStyle={styles.scrollContent}>
              <Text style={styles.sectionSubtitle}>
                Select an on-device multimodal model for camera scene analysis.
                Both models run strictly on-device using llama.rn.
              </Text>

              {CURATED_MODELS.map(renderModelCard)}
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    );
  },
);

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: companionColors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: companionColors.border,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: companionColors.textPrimary,
  },
  closeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: companionColors.primary,
  },
  content: {
    paddingHorizontal: 16,
  },
  scrollContent: {
    paddingTop: 14,
    paddingBottom: 32,
  },
  sectionSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: companionColors.textSecondary,
    marginBottom: 16,
  },
  modelCard: {
    backgroundColor: companionColors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: companionColors.border,
  },
  modelCardActive: {
    borderColor: companionColors.primary,
    backgroundColor: '#F7FCF8',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  titleContainer: {
    flex: 1,
    marginRight: 8,
  },
  modelName: {
    fontSize: 16,
    fontWeight: '700',
    color: companionColors.textPrimary,
    marginBottom: 2,
  },
  repoText: {
    fontSize: 12,
    color: companionColors.textSecondary,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  defaultBadge: {
    backgroundColor: '#E8F5E9',
  },
  defaultBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2E7D32',
  },
  previewBadge: {
    backgroundColor: '#FFF3E0',
  },
  previewBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E65100',
  },
  descriptionText: {
    fontSize: 13,
    lineHeight: 18,
    color: companionColors.textPrimary,
    marginBottom: 8,
  },
  noticeBox: {
    backgroundColor: '#FFFDE7',
    borderLeftWidth: 3,
    borderLeftColor: '#FBC02D',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    marginBottom: 10,
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 16,
    color: '#F57F17',
  },
  specsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  specItem: {
    fontSize: 12,
    color: companionColors.textSecondary,
  },
  specDivider: {
    fontSize: 12,
    color: companionColors.textSecondary,
    marginHorizontal: 6,
  },
  actionContainer: {
    marginTop: 4,
  },
  inUsePill: {
    backgroundColor: '#E8F5E9',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  inUseText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2E7D32',
  },
  selectButton: {
    backgroundColor: companionColors.primary,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  selectButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  downloadButton: {
    backgroundColor: companionColors.surface,
    borderWidth: 1.5,
    borderColor: companionColors.primary,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  downloadButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.primary,
  },
  downloadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    backgroundColor: '#F0F9F1',
    borderRadius: 8,
  },
  downloadingText: {
    marginLeft: 8,
    fontSize: 13,
    fontWeight: '500',
    color: companionColors.primary,
  },
  errorActionContainer: {
    gap: 8,
  },
  verificationErrorText: {
    fontSize: 12,
    color: '#D32F2F',
    backgroundColor: '#FFEBEE',
    padding: 8,
    borderRadius: 6,
  },
});
