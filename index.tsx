import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Modal,
  ActivityIndicator,
  Platform,
  StatusBar,
  RefreshControl,
  KeyboardAvoidingView,
  Keyboard,
  Alert,
  Share,
} from 'react-native';
import { BlurView } from 'expo-blur';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  FadeIn,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  FadeInDown,
  Layout,
  Easing,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

type Dream = {
  id: string;
  content: string;
  created_at: string;
  updated_at?: string;
};

type CardSize = 'compact' | 'normal' | 'large';

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

const smoothConfig = {
  duration: 300,
  easing: Easing.bezier(0.25, 0.1, 0.25, 1),
};

// J'ai rendu le mode 'compact' encore plus petit pour toi !
const cardSizeConfig = {
  compact: { maxChars: 40, padding: 10, fontSize: 13, lineHeight: 18 },
  normal: { maxChars: 120, padding: 18, fontSize: 15, lineHeight: 22 },
  large: { maxChars: 250, padding: 22, fontSize: 16, lineHeight: 24 },
};

export default function DreamJournal() {
  const [dreams, setDreams] = useState<Dream[]>([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isViewModalVisible, setIsViewModalVisible] = useState(false);
  const [selectedDream, setSelectedDream] = useState<Dream | null>(null);
  const [dreamText, setDreamText] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [editingDreamId, setEditingDreamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [cardSize, setCardSize] = useState<CardSize>('normal');
  const [copySuccess, setCopySuccess] = useState(false);

  const fabScale = useSharedValue(1);
  const fabRotation = useSharedValue(0);

  const filteredDreams = useMemo(() => {
    if (!searchQuery.trim()) return dreams;
    const query = searchQuery.toLowerCase();
    return dreams.filter((dream) =>
      dream.content.toLowerCase().includes(query)
    );
  }, [dreams, searchQuery]);

  const fetchDreams = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/api/dreams`);
      if (response.ok) {
        const data = await response.json();
        setDreams(data);
      }
    } catch (error) {
      console.error('Error fetching dreams:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDreams();
  }, [fetchDreams]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchDreams();
  }, [fetchDreams]);

  const saveDream = async () => {
    if (!dreamText.trim()) return;

    setSaving(true);
    try {
      if (isEditing && editingDreamId) {
        const response = await fetch(`${API_URL}/api/dreams/${editingDreamId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: dreamText.trim() }),
        });

        if (response.ok) {
          const updatedDream = await response.json();
          setDreams((prev) =>
            prev.map((d) => (d.id === editingDreamId ? updatedDream : d))
          );
        }
      } else {
        const response = await fetch(`${API_URL}/api/dreams`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: dreamText.trim() }),
        });

        if (response.ok) {
          const newDream = await response.json();
          setDreams((prev) => [newDream, ...prev]);
        }
      }
      closeModal();
    } catch (error) {
      console.error('Error saving dream:', error);
      Alert.alert('Erreur', 'Impossible de sauvegarder le rêve.');
    } finally {
      setSaving(false);
    }
  };

  const deleteDream = async (dreamId: string) => {
    Alert.alert(
      'Supprimer le rêve',
      'Êtes-vous sûr de vouloir supprimer ce rêve ?',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(`${API_URL}/api/dreams/${dreamId}`, {
                method: 'DELETE',
              });
              if (response.ok) {
                setDreams((prev) => prev.filter((d) => d.id !== dreamId));
                if (isViewModalVisible && selectedDream?.id === dreamId) {
                  setIsViewModalVisible(false);
                  setSelectedDream(null);
                }
              }
            } catch (error) {
              console.error('Error deleting dream:', error);
            }
          },
        },
      ]
    );
  };

  const getFormattedDreams = () => {
    return dreams
      .slice()
      .reverse()
      .map((dream, index) => `Rêve ${index + 1}\n${dream.content}`)
      .join('\n\n---\n\n');
  };

  const copyAllDreams = async () => {
    if (dreams.length === 0) {
      Alert.alert('Aucun rêve', 'Vous n\'avez pas encore de rêves à copier.');
      return;
    }

    await Clipboard.setStringAsync(getFormattedDreams());
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const downloadDreams = async () => {
    if (dreams.length === 0) {
      Alert.alert('Aucun rêve', 'Vous n\'avez pas encore de rêves à télécharger.');
      return;
    }

    const formattedDreams = getFormattedDreams();

    try {
      if (Platform.OS === 'web') {
        await Share.share({ message: formattedDreams });
      } else {
        const fileUri = `${FileSystem.documentDirectory}mes_reves.txt`;
        await FileSystem.writeAsStringAsync(fileUri, formattedDreams, {
          encoding: 'utf8', // CORRECTION ICI POUR L'ERREUR D'AVANT
        });
        
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(fileUri, {
            mimeType: 'text/plain',
            dialogTitle: 'Télécharger mes rêves',
          });
        } else {
          Alert.alert('Partage non disponible', 'Le partage n\'est pas disponible sur cet appareil.');
        }
      }
    } catch (error) {
      console.error('Error downloading dreams:', error);
      try {
        await Share.share({ message: formattedDreams, title: 'Mes rêves' });
      } catch (shareError) {
        Alert.alert('Erreur', 'Impossible de télécharger les rêves.');
      }
    }
  };

  const openModal = () => {
    fabRotation.value = withTiming(45, smoothConfig);
    setIsEditing(false);
    setEditingDreamId(null);
    setDreamText('');
    setIsModalVisible(true);
  };

  const openEditModal = (dream: Dream) => {
    setIsEditing(true);
    setEditingDreamId(dream.id);
    setDreamText(dream.content);
    setIsViewModalVisible(false);
    setIsModalVisible(true);
  };

  const closeModal = () => {
    fabRotation.value = withTiming(0, smoothConfig);
    setDreamText('');
    setIsEditing(false);
    setEditingDreamId(null);
    setIsModalVisible(false);
    Keyboard.dismiss();
  };

  const openViewModal = (dream: Dream) => {
    setSelectedDream(dream);
    setIsViewModalVisible(true);
  };

  const closeViewModal = () => {
    setSelectedDream(null);
    setIsViewModalVisible(false);
  };

  const cycleCardSize = () => {
    const sizes: CardSize[] = ['compact', 'normal', 'large'];
    const currentIndex = sizes.indexOf(cardSize);
    const nextIndex = (currentIndex + 1) % sizes.length;
    setCardSize(sizes[nextIndex]);
  };

  const fabAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: fabScale.value },
      { rotate: `${fabRotation.value}deg` },
    ],
  }));

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const truncateText = (text: string) => {
    const maxLength = cardSizeConfig[cardSize].maxChars;
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength).trim() + '...';
  };

  const getCardSizeLabel = () => {
    switch (cardSize) {
      case 'compact': return 'Compact';
      case 'normal': return 'Normal';
      case 'large': return 'Large';
    }
  };

  const getCardSizeIcon = () => {
    switch (cardSize) {
      case 'compact': return 'list';
      case 'normal': return 'grid-outline';
      case 'large': return 'square-outline';
    }
  };

  const DreamCard = ({ dream, index }: { dream: Dream; index: number }) => {
    const dreamNumber = dreams.length - dreams.findIndex((d) => d.id === dream.id);
    const config = cardSizeConfig[cardSize];
    
    return (
      <Animated.View
        entering={FadeInDown.delay(index * 40).duration(350).easing(Easing.out(Easing.cubic))}
        layout={Layout.duration(250).easing(Easing.inOut(Easing.cubic))}
        style={[styles.dreamCard, { marginBottom: cardSize === 'compact' ? 10 : 14 }]}
      >
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => openViewModal(dream)}
          style={styles.dreamCardTouchable}
        >
          <BlurView intensity={80} tint="dark" style={styles.dreamCardBlur}>
            <View style={styles.glassOverlay} />
            <View style={[styles.dreamCardContent, { padding: config.padding }]}>
              <View style={styles.dreamHeader}>
                <View style={[styles.dreamNumberBadge, cardSize === 'compact' && styles.dreamNumberBadgeCompact]}>
                  <Text style={[styles.dreamNumberText, cardSize === 'compact' && styles.dreamNumberTextCompact]}>
                    Rêve {dreamNumber}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={(e) => {
                    e.stopPropagation();
                    deleteDream(dream.id);
                  }}
                  style={styles.deleteButton}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="trash-outline" size={cardSize === 'compact' ? 16 : 18} color="rgba(255,255,255,0.4)" />
                </TouchableOpacity>
              </View>
              <Text style={[
                styles.dreamText, 
                { fontSize: config.fontSize, lineHeight: config.lineHeight }
              ]}>
                {truncateText(dream.content)}
              </Text>
              <Text style={[styles.dreamDate, cardSize === 'compact' && styles.dreamDateCompact]}>
                {formatDate(dream.created_at)}
              </Text>
            </View>
          </BlurView>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      
      <LinearGradient
        colors={['#050510', '#0d0d25', '#0a0a18']}
        style={StyleSheet.absoluteFill}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />
      
      <View style={styles.decorativeOrb1} />
      <View style={styles.decorativeOrb2} />
      <View style={styles.decorativeOrb3} />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Dream Journal</Text>
            <Text style={styles.headerSubtitle}>
              {filteredDreams.length} {filteredDreams.length === 1 ? 'rêve' : 'rêves'}
              {searchQuery ? ' trouvé(s)' : ''}
            </Text>
          </View>
          
          <View style={styles.headerButtons}>
            <TouchableOpacity
              style={styles.headerButton}
              onPress={copyAllDreams}
              activeOpacity={0.7}
            >
              <BlurView intensity={100} tint="dark" style={styles.headerButtonBlur}>
                <View style={styles.glassButtonOverlay} />
                <Ionicons 
                  name={copySuccess ? 'checkmark' : 'copy-outline'} 
                  size={20} 
                  color={copySuccess ? '#4ade80' : '#fff'} 
                />
              </BlurView>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.headerButton}
              onPress={downloadDreams}
              activeOpacity={0.7}
            >
              <BlurView intensity={100} tint="dark" style={styles.headerButtonBlur}>
                <View style={styles.glassButtonOverlay} />
                <Ionicons name="download-outline" size={20} color="#fff" />
              </BlurView>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.controlsRow}>
          <View style={styles.searchContainer}>
            <BlurView intensity={80} tint="dark" style={styles.searchBlur}>
              <View style={styles.glassSearchOverlay} />
              <View style={styles.searchInner}>
                <Ionicons name="search" size={18} color="rgba(255,255,255,0.5)" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Rechercher..."
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.5)" />
                  </TouchableOpacity>
                )}
              </View>
            </BlurView>
          </View>

          {/* C'EST ICI LE BOUTON POUR CHANGER LA TAILLE DES RÊVES ! */}
          <TouchableOpacity
            style={styles.sizeToggle}
            onPress={cycleCardSize}
            activeOpacity={0.7}
          >
            <BlurView intensity={80} tint="dark" style={styles.sizeToggleBlur}>
              <View style={styles.glassButtonOverlay} />
              <Ionicons name={getCardSizeIcon() as any} size={18} color="#a78bfa" />
              <Text style={styles.sizeToggleText}>{getCardSizeLabel()}</Text>
            </BlurView>
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#a78bfa" />
            <Text style={styles.loadingText}>Chargement de vos rêves...</Text>
          </View>
        ) : filteredDreams.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="moon-outline" size={80} color="rgba(167, 139, 250, 0.4)" />
            <Text style={styles.emptyTitle}>
              {searchQuery ? 'Aucun résultat' : 'Aucun rêve'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery
                ? 'Essayez avec d\'autres mots-clés'
                : 'Appuyez sur + pour noter votre premier rêve'}
            </Text>
          </View>
        ) : (
          <ScrollView
            style={styles.dreamsList}
            contentContainerStyle={styles.dreamsListContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#a78bfa"
              />
            }
          >
            {filteredDreams.map((dream, index) => (
              <DreamCard key={dream.id} dream={dream} index={index} />
            ))}
            <View style={styles.listFooter} />
          </ScrollView>
        )}

        <AnimatedTouchable
          style={[styles.fab, fabAnimatedStyle]}
          onPress={openModal}
          onPressIn={() => (fabScale.value = withTiming(0.92, { duration: 100 }))}
          onPressOut={() => (fabScale.value = withTiming(1, { duration: 150 }))}
          activeOpacity={1}
        >
          <LinearGradient
            colors={['#a78bfa', '#8b5cf6', '#7c3aed']}
            style={styles.fabGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Ionicons name="add" size={32} color="#fff" />
          </LinearGradient>
        </AnimatedTouchable>

        {/* MODAL CORRIGÉ POUR QUE LE BOUTON NE DISPARAISSE PLUS */}
        <Modal
          visible={isModalVisible}
          transparent
          animationType="none"
          onRequestClose={closeModal}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalContainer}
          >
            <Animated.View
              entering={FadeIn.duration(200)}
              exiting={FadeOut.duration(200)}
              style={styles.modalOverlay}
            >
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                onPress={closeModal}
                activeOpacity={1}
              />
            </Animated.View>

            <Animated.View
              entering={SlideInDown.duration(400).easing(Easing.out(Easing.cubic))}
              exiting={SlideOutDown.duration(300).easing(Easing.in(Easing.cubic))}
              style={styles.modalContent}
            >
              <BlurView intensity={120} tint="dark" style={styles.modalBlur}>
                <View style={styles.glassModalOverlay} />
                <View style={styles.modalInner}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalHandle} />
                    <Text style={styles.modalTitle}>
                      {isEditing ? 'Modifier le rêve' : 'Nouveau rêve'}
                    </Text>
                    <Text style={styles.modalSubtitle}>
                      {isEditing
                        ? 'Modifiez les détails de votre rêve'
                        : 'Décrivez votre rêve en détail'}
                    </Text>
                  </View>

                  <View style={styles.dreamInputContainer}>
                    <TextInput
                      style={styles.dreamInput}
                      placeholder="Commencez à écrire..."
                      placeholderTextColor="rgba(255,255,255,0.3)"
                      multiline
                      value={dreamText}
                      onChangeText={setDreamText}
                      autoFocus
                      textAlignVertical="top"
                    />
                  </View>

                  <View style={styles.modalActions}>
                    <TouchableOpacity
                      style={styles.cancelButton}
                      onPress={closeModal}
                    >
                      <Text style={styles.cancelButtonText}>Annuler</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.saveButton,
                        !dreamText.trim() && styles.saveButtonDisabled,
                      ]}
                      onPress={saveDream}
                      disabled={!dreamText.trim() || saving}
                    >
                      <LinearGradient
                        colors={
                          dreamText.trim()
                            ? ['#a78bfa', '#8b5cf6']
                            : ['#3f3f5a', '#2f2f4a']
                        }
                        style={styles.saveButtonGradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                      >
                        {saving ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <>
                            <Ionicons name={isEditing ? 'checkmark' : 'sparkles'} size={18} color="#fff" />
                            <Text style={styles.saveButtonText}>
                              {isEditing ? 'Enregistrer' : 'Sauvegarder'}
                            </Text>
                          </>
                        )}
                      </LinearGradient>
                    </TouchableOpacity>
                  </View>
                </View>
              </BlurView>
            </Animated.View>
          </KeyboardAvoidingView>
        </Modal>

        <Modal
          visible={isViewModalVisible}
          transparent
          animationType="none"
          onRequestClose={closeViewModal}
        >
          <View style={styles.modalContainer}>
            <Animated.View
              entering={FadeIn.duration(200)}
              exiting={FadeOut.duration(200)}
              style={styles.modalOverlay}
            >
              <TouchableOpacity
                style={StyleSheet.absoluteFill}
                onPress={closeViewModal}
                activeOpacity={1}
              />
            </Animated.View>

            {selectedDream && (
              <Animated.View
                entering={SlideInDown.duration(400).easing(Easing.out(Easing.cubic))}
                exiting={SlideOutDown.duration(300).easing(Easing.in(Easing.cubic))}
                style={styles.viewModalContent}
              >
                <BlurView intensity={120} tint="dark" style={styles.modalBlur}>
                  <View style={styles.glassModalOverlay} />
                  <View style={styles.viewModalInner}>
                    <View style={styles.modalHeader}>
                      <View style={styles.modalHandle} />
                      <View style={styles.viewModalTitleRow}>
                        <View style={styles.dreamNumberBadgeLarge}>
                          <Text style={styles.dreamNumberTextLarge}>
                            Rêve {dreams.length - dreams.findIndex((d) => d.id === selectedDream.id)}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => openEditModal(selectedDream)}
                          style={styles.editButton}
                        >
                          <Ionicons name="pencil" size={20} color="#a78bfa" />
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.viewModalDate}>
                        {formatDate(selectedDream.created_at)}
                      </Text>
                    </View>

                    <View style={styles.viewModalScrollContainer}>
                      <ScrollView
                        style={styles.viewModalScroll}
                        showsVerticalScrollIndicator={true}
                        nestedScrollEnabled={true}
                      >
                        <Text style={styles.viewModalText}>{selectedDream.content}</Text>
                      </ScrollView>
                    </View>

                    <View style={styles.viewModalActions}>
                      <TouchableOpacity
                        style={styles.viewModalDeleteButton}
                        onPress={() => deleteDream(selectedDream.id)}
                      >
                        <Ionicons name="trash-outline" size={20} color="#ef4444" />
                        <Text style={styles.viewModalDeleteText}>Supprimer</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.viewModalCloseButton}
                        onPress={closeViewModal}
                      >
                        <Text style={styles.viewModalCloseText}>Fermer</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </BlurView>
              </Animated.View>
            )}
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#050510',
  },
  safeArea: {
    flex: 1,
  },
  decorativeOrb1: {
    position: 'absolute',
    width: 400,
    height: 400,
    borderRadius: 200,
    backgroundColor: 'rgba(139, 92, 246, 0.08)',
    top: -150,
    right: -150,
  },
  decorativeOrb2: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(99, 102, 241, 0.06)',
    bottom: 50,
    left: -100,
  },
  decorativeOrb3: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(167, 139, 250, 0.05)',
    top: '40%',
    right: -50,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 2,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  headerButton: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  headerButtonBlur: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  glassButtonOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  controlsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 12,
    gap: 10,
  },
  searchContainer: {
    flex: 1,
  },
  searchBlur: {
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  glassSearchOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  searchInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    fontSize: 15,
  },
  sizeToggle: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  sizeToggleBlur: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.3)',
    overflow: 'hidden',
  },
  sizeToggleText: {
    color: '#a78bfa',
    fontSize: 13,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: 'rgba(255,255,255,0.5)',
    marginTop: 16,
    fontSize: 16,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: '#fff',
    marginTop: 20,
  },
  emptySubtitle: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
    marginTop: 8,
  },
  dreamsList: {
    flex: 1,
  },
  dreamsListContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  listFooter: {
    height: 100,
  },
  dreamCard: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  dreamCardTouchable: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  dreamCardBlur: {
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  glassOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  dreamCardContent: {
    padding: 18,
  },
  dreamHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  dreamNumberBadge: {
    backgroundColor: 'rgba(167, 139, 250, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.3)',
  },
  dreamNumberBadgeCompact: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  dreamNumberText: {
    color: '#c4b5fd',
    fontSize: 12,
    fontWeight: '600',
  },
  dreamNumberTextCompact: {
    fontSize: 11,
  },
  deleteButton: {
    padding: 6,
  },
  dreamText: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 10,
  },
  dreamDate: {
    color: 'rgba(255,255,255,0.35)',
    fontSize: 12,
  },
  dreamDateCompact: {
    fontSize: 11,
  },
  fab: {
    position: 'absolute',
    bottom: 30,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    shadowColor: '#8b5cf6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 12,
  },
  fabGradient: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  modalContent: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: 'hidden',
    maxHeight: '85%', 
  },
  modalBlur: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: 'hidden',
  },
  glassModalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  modalInner: {
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    flexShrink: 1, 
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: 2,
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 6,
  },
  modalSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
  },
  dreamInputContainer: {
    flexShrink: 1,
    minHeight: 100, 
    maxHeight: 250, 
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  dreamInput: {
    flex: 1,
    padding: 16,
    color: '#fff',
    fontSize: 16,
    lineHeight: 24,
    minHeight: 100,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  saveButton: {
    flex: 1.5,
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  viewModalContent: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: 'hidden',
    maxHeight: '75%',
  },
  viewModalInner: {
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  viewModalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginBottom: 8,
  },
  dreamNumberBadgeLarge: {
    backgroundColor: 'rgba(167, 139, 250, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.3)',
  },
  dreamNumberTextLarge: {
    color: '#c4b5fd',
    fontSize: 16,
    fontWeight: '700',
  },
  editButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(167, 139, 250, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.3)',
  },
  viewModalDate: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 14,
  },
  viewModalScrollContainer: {
    height: 200,
    marginVertical: 16,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  viewModalScroll: {
    flex: 1,
    padding: 16,
  },
  viewModalText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 16,
    lineHeight: 26,
  },
  viewModalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  viewModalDeleteButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    gap: 8,
  },
  viewModalDeleteText: {
    color: '#ef4444',
    fontSize: 15,
    fontWeight: '600',
  },
  viewModalCloseButton: {
    flex: 1.5,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  viewModalCloseText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
