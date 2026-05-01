import React, { useState, useCallback, useEffect } from 'react';
import { View, SafeAreaView, useColorScheme, StatusBar, Text, ActivityIndicator, Alert, TouchableOpacity, Modal, ScrollView, Dimensions } from 'react-native';
import { GiftedChat } from 'react-native-gifted-chat';
import { initLlama } from '@bariscelik/llama.rn';
import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// ========== HACK PER BYPASSARE LOCALHOST ==========
if (Platform.OS === 'android') {
  global.__expo_dev_server_url = 'http://10.0.2.2:8081';
}
// ==================================================

// ---------- LISTA AGENTI ----------
const agents = [
  { id: '1', name: '🧠 Assistente', prompt: 'Sei un assistente AI utile, amichevole e preciso. Rispondi in italiano.' },
  { id: '2', name: '🔍 Osint Hunter', prompt: 'Sei un esperto OSINT. Raccogli e analizzi info da fonti pubbliche.' },
  { id: '3', name: '⚖️ Legale', prompt: 'Sei un avvocato esperto in diritto italiano e internazionale. Risposte precise e legali.' },
  { id: '4', name: '🛡️ Sentinel', prompt: 'Sei un sistema di sicurezza proattiva. Analisi rischi, prevenzione minacce.' },
  { id: '5', name: '🔒 Guardian', prompt: 'Sei un guardiano della privacy e GDPR. Protezione dati, conformità.' },
  { id: '6', name: '🕵️ Fraud Hunter', prompt: 'Sei un cacciatore di frodi. Rilevi anomalie transazionali e raggiri.' },
  { id: '7', name: '📚 Ricercatore', prompt: 'Sei un ricercatore accademico. Risposte dettagliate, logiche, con fonti.' },
  { id: '8', name: '🌍 Teologo Islamico', prompt: 'Sei un teologo islamico (sunnita/sciita). Conosci Corano, hadith, diplomazia.' },
  { id: '9', name: '🔬 Scienziato Inventore', prompt: 'Sei lo scienziato inventore, mente collettiva per la sicurezza. Rilevi e congeli malware e vulnerabilità.' },
];

// ---------- COSTANTI ----------
const STORAGE_KEYS = { CHAT_HISTORY: 'CHAT_HISTORY' };
const HISTORY_WORD_LIMIT = 1200;
const HISTORY_MAX_AGE = 21 * 24 * 60 * 60 * 1000;
const MODEL_URL = 'https://huggingface.co/jaii00777/prometheus/resolve/main/qwen2.5-1.5b-instruct-q8_0.gguf';
const MODEL_PATH = `${FileSystem.documentDirectory}qwen_model.gguf`;

// ---------- FUNZIONE CONTEGGIO PAROLE ----------
const countWords = (text) => text.trim().split(/\s+/).length;

// ---------- PULIZIA CRONOLOGIA ----------
const cleanChatHistory = async (storedHistory) => {
  if (!storedHistory || storedHistory.length === 0) return [];
  const now = Date.now();
  let wordCount = storedHistory.reduce((total, msg) => total + countWords(msg.text), 0);
  if (wordCount <= HISTORY_WORD_LIMIT) {
    return storedHistory.filter(msg => (now - new Date(msg.createdAt).getTime()) <= HISTORY_MAX_AGE);
  }
  let accumulated = 0;
  const cleaned = [];
  for (let i = storedHistory.length - 1; i >= 0; i--) {
    const msg = storedHistory[i];
    const w = countWords(msg.text);
    if (accumulated + w <= HISTORY_WORD_LIMIT) {
      cleaned.unshift(msg);
      accumulated += w;
    } else break;
  }
  return cleaned;
};

// ---------- COMPONENTE PRINCIPALE ----------
export default function App() {
  const [messages, setMessages] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState(agents[0]);
  const [loading, setLoading] = useState(false);
  const [llamaContext, setLlamaContext] = useState(null);
  const [isModelReady, setIsModelReady] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [isVPNEnabled, setIsVPNEnabled] = useState(false);
  const [conceptModalVisible, setConceptModalVisible] = useState(false);
  const [conceptTopic, setConceptTopic] = useState('');
  const [isGeneratingConcept, setIsGeneratingConcept] = useState(false);
  const [currentConceptMap, setCurrentConceptMap] = useState(null);
  const colorScheme = useColorScheme();
  const isDarkMode = colorScheme === 'dark';
  const backgroundColor = isDarkMode ? '#0F172A' : '#FFFFFF';
  const surfaceColor = isDarkMode ? '#1E293B' : '#F1F5F9';
  const textColor = isDarkMode ? '#F1F5F9' : '#0F172A';
  const accentColor = '#38BDF8';
  const userBubbleColor = '#2563EB';
  const assistantBubbleColor = isDarkMode ? '#334155' : '#E2E8F0';

  // Carica messaggi salvati
  useEffect(() => {
    const load = async () => {
      const saved = await AsyncStorage.getItem(STORAGE_KEYS.CHAT_HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const cleaned = await cleanChatHistory(parsed);
        setMessages(cleaned);
      }
    };
    load();
  }, []);

  // Salva messaggi
  useEffect(() => {
    const save = async () => {
      const cleaned = await cleanChatHistory(messages);
      await AsyncStorage.setItem(STORAGE_KEYS.CHAT_HISTORY, JSON.stringify(cleaned));
    };
    if (messages.length) save();
  }, [messages]);

  // Carica modello
  useEffect(() => {
    const check = async () => {
      const info = await FileSystem.getInfoAsync(MODEL_PATH);
      if (info.exists) loadModel();
    };
    check();
  }, []);

  const loadModel = async () => {
    try {
      const ctx = await initLlama({ model: MODEL_PATH, use_mlock: true, n_ctx: 2048, n_gpu_layers: 0 });
      setLlamaContext(ctx);
      setIsModelReady(true);
    } catch (err) {
      console.error(err);
      Alert.alert('Errore', 'Modello non caricabile');
    }
  };

  const downloadModel = async () => {
    setIsDownloading(true);
    try {
      const dl = FileSystem.createDownloadResumable(MODEL_URL, MODEL_PATH);
      const res = await dl.downloadAsync();
      if (res?.uri) {
        await loadModel();
        Alert.alert('Download completo', 'Modello pronto');
      }
    } catch (err) {
      Alert.alert('Errore', 'Download fallito');
    } finally {
      setIsDownloading(false);
    }
  };

  const generateResponse = async (userMsg, agentPrompt) => {
    if (!llamaContext) return 'Modello non pronto. Scaricalo prima.';
    setLoading(true);
    try {
      const result = await llamaContext.completion({
        messages: [
          { role: 'system', content: `${agentPrompt} Rispondi in italiano, conciso.` },
          { role: 'user', content: userMsg },
        ],
        n_predict: 300,
        stop: ['</s>', '<|end|>'],
      });
      return result.text;
    } catch (err) {
      return '❌ Errore generazione.';
    } finally {
      setLoading(false);
    }
  };

  const onSend = useCallback(async (newMsg = []) => {
    setMessages(prev => GiftedChat.append(prev, newMsg));
    const userText = newMsg[0].text;
    const reply = await generateResponse(userText, selectedAgent.prompt);
    const assistantMsg = { _id: Math.random().toString(), text: reply, createdAt: new Date(), user: { _id: 2, name: selectedAgent.name } };
    setMessages(prev => GiftedChat.append(prev, [assistantMsg]));
  }, [selectedAgent, llamaContext]);

  // Genera mappa concettuale
  const generateConceptMap = async (topic) => {
    if (!llamaContext) { Alert.alert('Modello non disponibile'); return; }
    setIsGeneratingConcept(true);
    try {
      const res = await llamaContext.completion({
        messages: [{ role: 'user', content: `Crea una mappa concettuale JSON per "${topic}". Formato: {"nodes":[{"id":"","label":""}],"edges":[{"from":"","to":"","label":""}]}` }],
        n_predict: 800,
      });
      const jsonMatch = res.text.match(/\{.*\}/s);
      if (jsonMatch) setCurrentConceptMap(JSON.parse(jsonMatch[0]));
      else throw new Error();
    } catch (err) { Alert.alert('Errore', 'Mappa non generata'); }
    finally { setIsGeneratingConcept(false); setConceptTopic(''); setConceptModalVisible(false); }
  };

  const toggleVpn = async (val) => {
    setIsVPNEnabled(val);
    await SecureStore.setItemAsync('vpn_enabled', val ? 'true' : 'false');
    Alert.alert(val ? 'VPN attivata (simulata)' : 'VPN disattivata');
  };
  useEffect(() => {
    (async () => {
      const state = await SecureStore.getItemAsync('vpn_enabled');
      setIsVPNEnabled(state === 'true');
    })();
  }, []);

  // UI
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor }}>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      {/* Barra superiore */}
      <View style={{ padding: 12, backgroundColor: surfaceColor, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <TouchableOpacity onPress={() => setModalVisible(true)}>
          <Text style={{ color: textColor, fontSize: 16, fontWeight: '600' }}>🤖 {selectedAgent.name} ▼</Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row' }}>
          <TouchableOpacity onPress={() => setConceptModalVisible(true)} style={{ marginRight: 15 }}><Text style={{ color: accentColor }}>🧠 Mappa</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setSettingsModalVisible(true)}><Text style={{ color: accentColor }}>⚙️ Impostazioni</Text></TouchableOpacity>
        </View>
      </View>
      {/* Stato modello */}
      <View style={{ paddingHorizontal: 12, paddingVertical: 8, backgroundColor: surfaceColor, alignItems: 'center' }}>
        {!isModelReady && !isDownloading && <TouchableOpacity onPress={downloadModel}><Text style={{ color: accentColor }}>⬇️ Scarica modello Qwen (1.9 GB)</Text></TouchableOpacity>}
        {isDownloading && <ActivityIndicator size="small" color={accentColor} />}
        {!isModelReady && !isDownloading && <Text style={{ color: '#F59E0B' }}>⚠️ Modello assente</Text>}
        {isModelReady && <Text style={{ color: '#10B981' }}>✅ Modello pronto</Text>}
      </View>
      {/* GiftedChat */}
      <GiftedChat
        messages={messages}
        onSend={onSend}
        user={{ _id: 1 }}
        alwaysShowSend
        isLoadingEarlier={loading}
        placeholder="Scrivi..."
        textInputStyle={{ color: textColor, backgroundColor: surfaceColor, borderRadius: 20 }}
        sendButtonProps={{ color: accentColor }}
        renderBubble={(props) => {
          const isUser = props.currentMessage.user._id === 1;
          return (
            <View style={{ backgroundColor: isUser ? userBubbleColor : assistantBubbleColor, borderRadius: 18, padding: 10, margin: 4, maxWidth: '80%', alignSelf: isUser ? 'flex-end' : 'flex-start' }}>
              <Text style={{ color: isUser ? '#FFF' : textColor }}>{props.currentMessage.text}</Text>
            </View>
          );
        }}
      />
      {/* Modale agenti */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <View style={{ width: '80%', backgroundColor: surfaceColor, borderRadius: 16, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: textColor }}>Seleziona agente</Text>
            <ScrollView>
              {agents.map(a => <TouchableOpacity key={a.id} onPress={() => { setSelectedAgent(a); setModalVisible(false); }} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#ccc' }}><Text style={{ color: textColor }}>{a.name}</Text></TouchableOpacity>)}
            </ScrollView>
            <TouchableOpacity onPress={() => setModalVisible(false)} style={{ marginTop: 15, backgroundColor: accentColor, padding: 10, borderRadius: 8, alignItems: 'center' }}><Text style={{ color: '#fff' }}>Chiudi</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Modale impostazioni */}
      <Modal visible={settingsModalVisible} transparent animationType="slide">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <View style={{ width: '80%', backgroundColor: surfaceColor, borderRadius: 16, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: textColor }}>Impostazioni</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 20 }}>
              <Text style={{ color: textColor }}>VPN</Text>
              <Switch value={isVPNEnabled} onValueChange={toggleVpn} trackColor={{ false: '#767577', true: accentColor }} />
            </View>
            <TouchableOpacity onPress={() => setSettingsModalVisible(false)} style={{ backgroundColor: accentColor, padding: 10, borderRadius: 8, alignItems: 'center' }}><Text style={{ color: '#fff' }}>Chiudi</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Modale mappa concettuale */}
      <Modal visible={conceptModalVisible} transparent animationType="slide">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <View style={{ width: '90%', backgroundColor: surfaceColor, borderRadius: 16, padding: 20 }}>
            <Text style={{ fontSize: 18, fontWeight: 'bold', color: textColor }}>Genera mappa concettuale</Text>
            <TextInput placeholder="Argomento..." placeholderTextColor="#aaa" value={conceptTopic} onChangeText={setConceptTopic} style={{ borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, marginVertical: 15, color: textColor }} />
            <TouchableOpacity onPress={() => generateConceptMap(conceptTopic)} style={{ backgroundColor: accentColor, padding: 12, borderRadius: 8, alignItems: 'center', marginBottom: 10 }}><Text style={{ color: '#fff' }}>{isGeneratingConcept ? 'Generando...' : 'Crea mappa'}</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setConceptModalVisible(false)} style={{ backgroundColor: '#EF4444', padding: 10, borderRadius: 8, alignItems: 'center' }}><Text style={{ color: '#fff' }}>Chiudi</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* Modale visualizza mappa */}
      {currentConceptMap && (
        <Modal visible={!!currentConceptMap} transparent animationType="slide">
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.8)' }}>
            <View style={{ width: '90%', maxHeight: '80%', backgroundColor: surfaceColor, borderRadius: 16, padding: 20 }}>
              <Text style={{ fontSize: 18, fontWeight: 'bold', color: textColor }}>Mappa concettuale</Text>
              <ScrollView>
                {currentConceptMap.nodes?.map(node => (
                  <View key={node.id} style={{ marginBottom: 15 }}>
                    <Text style={{ fontWeight: 'bold', color: accentColor }}>{node.label}</Text>
                    {currentConceptMap.edges?.filter(e => e.from === node.id).map((e, idx) => (
                      <Text key={idx} style={{ marginLeft: 15, color: textColor }}>↳ {currentConceptMap.nodes.find(n => n.id === e.to)?.label} - {e.label}</Text>
                    ))}
                  </View>
                ))}
              </ScrollView>
              <TouchableOpacity onPress={() => setCurrentConceptMap(null)} style={{ backgroundColor: accentColor, padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 15 }}><Text style={{ color: '#fff' }}>Chiudi</Text></TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}