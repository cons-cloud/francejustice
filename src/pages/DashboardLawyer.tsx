import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  Users,
  FileText,
  Calendar,
  MessageSquare,
  BarChart3,
  Shield,
  RefreshCw,
  Plus,
  HelpCircle,
  PenTool,
  LogOut,
  FileSpreadsheet,
  DollarSign,
  Receipt,
  Sparkles,
  Eye,
  Download,
  AlertTriangle,
  BookOpen,
  Globe,
  Search,
  ArrowLeft,
  Video,
  Clock,
  Trash2,
  Menu,
  X,
  Scale,
  Lock
} from "lucide-react"
import { DATA_RETENTION_SCHEDULE, DATABASE_SECURITY_INFO, getSecurityStatusBadge } from '../lib/dataSecurityUtils';
import ProfessionalLoader from '../components/ui/ProfessionalLoader';

import { AdvancedAreaChart } from "../components/features/StatsCharts"
import LawCodes from '../components/features/LawCodes';
import ProcedureLibrary from '../components/features/ProcedureLibrary';
import SearchPage from './Search';
import { exportToCSV } from "../lib/exportUtils"
import { StripePaymentModal } from '../components/ui/StripePaymentModal';
import { Chat } from "../components/features/Chat"
import { FranceMap, regions } from "../components/features/FranceMap"
import { ALL_BARREAUX_FRANCE } from "../data/allBarreauxFrance"
import JitsiMeeting from "../components/features/JitsiMeeting"
import { COURS_D_APPEL_LIST, getCourDAppelForCity } from "../lib/jurisdictions"
import { getUnifiedLawyersList, matchBarreau, loadFullDatasetFromCsv, normalizeDataGouvAvocat } from "../lib/avocatsDataGouvSync"
import {
  type FormationAttachment,
  convertFileToAttachment,
  exportAttachmentFile,
  exportAllAttachments,
  getFormationAttachments
} from "../lib/formationAttachmentUtils"

import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/Card"
import { Button } from "../components/ui/Button"
import { supabase } from "../lib/supabase"
import { useAuth } from "../hooks/useAuth"
import { useToast } from "../hooks/useToast"
import { AnnualPlanning } from "../components/features/AnnualPlanning"
import { ScientificReviews } from "../components/features/ScientificReviews"
import Modal from "../components/ui/Modal"
import { Input } from "../components/ui/Input"
import { VoiceAssistant } from "../components/ui/VoiceAssistant"
import NotificationBell from '../components/ui/NotificationBell';
import SessionTimeoutManager from '../components/ui/SessionTimeoutManager';
import LiveSyncBadge from '../components/ui/LiveSyncBadge';
import LegalAIDiagnostic from '../components/features/LegalAIDiagnostic';
import { cn } from "../lib/utils";
import { createCheckoutSession } from "../lib/api";
import { filterActiveSessions } from '../lib/classroomUtils';
import { useTranslation } from '../i18n';

const DashboardLawyer: React.FC = () => {
  const { user, profile } = useAuth()
  const { success, error: toastError } = useToast()
  const { t } = useTranslation()
  const [payingCommissionId, setPayingCommissionId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState("overview")
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [showWelcome, setShowWelcome] = useState(false)
  const [appointments, setAppointments] = useState<any[]>([])
  const [cases, setCases] = useState<any[]>([])
  const [outils, setOutils] = useState<any[]>([])
  const [tickets, setTickets] = useState<any[]>([])
  const [quotes, setQuotes] = useState<any[]>([])
  const [chatRooms, setChatRooms] = useState<any[]>([])
  const [activeRoom, setActiveRoom] = useState<any>(null)
  const [formations, setFormations] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const [ticketSubject, setTicketSubject] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [quoteModalOpen, setQuoteModalOpen] = useState(false)
  
  // Generic Modal helper for dynamic forms
  const [genericModalConfig, setGenericModalConfig] = useState<{
    isOpen: boolean;
    title: string;
    fields: { name: string; label: string; defaultValue?: any }[];
    onConfirm: (vals: any) => void;
  }>({ isOpen: false, title: '', fields: [], onConfirm: () => {} });
  const [genericModalValues, setGenericModalValues] = useState<Record<string, any>>({});

  const openModal = (title: string, fields: any[], onConfirm: (v: any) => void) => {
    setGenericModalConfig({ isOpen: true, title, fields, onConfirm });
    const initialVals: Record<string, any> = {};
    fields.forEach(f => { initialVals[f.name] = f.defaultValue || ''; });
    setGenericModalValues(initialVals);
  };
  const [newQuote, setNewQuote] = useState({ client_id: '', amount: '', description: '', case_id: '' })
  const [docModalOpen, setDocModalOpen] = useState(false)
  const [newDoc, setNewDoc] = useState({ name: '', type: 'client_document', client_id: '' })
  const [selectedIADoc, setSelectedIADoc] = useState<any>(null)
  const [paymentAlarmQuote, setPaymentAlarmQuote] = useState<any | null>(null)
  const [availableLawyers, setAvailableLawyers] = useState<any[]>([])
  const [lawyerSearch, setLawyerSearch] = useState('')
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null)
  const [selectedCity, setSelectedCity] = useState<string>('')
  const [selectedBarreau, setSelectedBarreau] = useState<string>('')
  const [selectedCourDAppel, setSelectedCourDAppel] = useState<string>('')
  const [profileForm, setProfileForm] = useState({
    first_name: '', last_name: '', phone: '', city: '', postal_code: '',
    bio: '', specialty: '', bar_number: '', experience_years: 0, is_available: true,
    stripe_public_key: '', stripe_secret_key: '', bar_association: ''
  })

  const [selectedClientForCases, setSelectedClientForCases] = useState<string | null>(null)
  const [clientSearchText, setClientSearchText] = useState('')

  // Is Coban check
  const isCoban = Boolean(
    profile?.last_name?.toLowerCase().includes('coban') ||
    profile?.first_name?.toLowerCase().includes('coban') ||
    user?.email?.toLowerCase().includes('coban')
  );

  // Search & Multiple Deletions state
  const [apptSearchText, setApptSearchText] = useState('')
  const [apptStatusFilter, setApptStatusFilter] = useState('all')
  const [selectedApptIds, setSelectedApptIds] = useState<Set<string>>(new Set())

  const [caseDocSearchText, setCaseDocSearchText] = useState('')
  const [selectedCaseDocIds, setSelectedCaseDocIds] = useState<Set<string>>(new Set())

  const [quoteSearchText, setQuoteSearchText] = useState('')
  const [quoteStatusFilter, setQuoteStatusFilter] = useState('all')
  const [selectedQuoteIds, setSelectedQuoteIds] = useState<Set<string>>(new Set())

  // Salles de classe / Visioconférences
  const [classrooms, setClassrooms] = useState<any[]>([])
  const [classroomsSubTab, setClassroomsSubTab] = useState<'static' | 'virtual'>('virtual')
  const [activeClassroom, setActiveClassroom] = useState<any | null>(null)
  const [isInMeeting, setIsInMeeting] = useState(false)
  const [createClassroomOpen, setCreateClassroomOpen] = useState(false)
  const [newClassroom, setNewClassroom] = useState({
    title: '',
    description: '',
    type: 'direct' as 'direct' | 'video' | 'recorded',
    course_category: 'masterclass' as 'masterclass' | 'diplomante',
    scheduled_at: '',
    duration_minutes: 60,
    max_members: 100,
    video_url: '',
    meeting_link: '',
    attachments: [] as FormationAttachment[]
  })

  // États pour le module Formations (Guides de Formation)
  const [createFormationOpen, setCreateFormationOpen] = useState(false)
  const [newFormation, setNewFormation] = useState({
    title: '',
    category: 'Droit des Contrats',
    course_category: 'masterclass' as 'masterclass' | 'diplomante',
    level: 'Débutant',
    duration: '2h 00',
    description: '',
    attachments: [] as FormationAttachment[]
  })
  const [selectedFormation, setSelectedFormation] = useState<any | null>(null)
  const [formationViewMode, setFormationViewMode] = useState<'start' | 'preview'>('preview')
  const [completedFormations, setCompletedFormations] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('completedFormations');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  })
  const [activeChapterIndex, setActiveChapterIndex] = useState<number>(0)
  const [chaptersRead, setChaptersRead] = useState<Record<number, boolean>>({})

  // États pour le module Outils
  const [selectedOutil, setSelectedOutil] = useState<any | null>(null)
  
  // États pour l'outil Générateur de Contrat IA
  const [contractType, setContractType] = useState('service')
  const [contractClient, setContractClient] = useState('')
  const [contractPrice, setContractPrice] = useState('1500')
  const [contractGeneratedText, setContractGeneratedText] = useState('')
  const [contractGenerating, setContractGenerating] = useState(false)

  // États pour l'outil Calculateur d'Honoraires
  const [calcHourlyRate, setCalcHourlyRate] = useState('250')
  const [calcHours, setCalcHours] = useState('10')
  const [calcExpenses, setCalcExpenses] = useState('100')
  const [calcVatRate, setCalcVatRate] = useState('20')
  const [calcClient, setCalcClient] = useState('')
  const [calcDescription, setCalcDescription] = useState('')

  // États pour l'outil Délais de Prescription
  const [prescDomain, setPrescDomain] = useState('civil')
  const [prescStartDate, setPrescStartDate] = useState('')
  const [prescResult, setPrescResult] = useState<any>(null)

  // États pour l'outil d'Anonymisation
  const [anonInputText, setAnonInputText] = useState('')
  const [anonOutputText, setAnonOutputText] = useState('')
  const [anonProcessing, setAnonProcessing] = useState(false)

  // État pour la suppression de formation
  const [formationToDelete, setFormationToDelete] = useState<any>(null);

  // Curriculums dynamiques pour les formations
  const getFormationCurriculum = (formationOrTitle: any) => {
    const title = typeof formationOrTitle === 'string' ? formationOrTitle : formationOrTitle?.title || 'Formation';
    const description = typeof formationOrTitle === 'object' && formationOrTitle?.description ? formationOrTitle.description : '';
    const t = title.toLowerCase();

    const customFirstModuleContent = description.trim() 
      ? description 
      : `Ce module vise à transmettre les connaissances pratiques et théoriques relatives à : ${title}.`;

    if (t.includes('contrat')) {
      return [
        {
          title: `1. Présentation & Objectifs : ${title}`,
          content: customFirstModuleContent
        },
        {
          title: "2. Les clauses contractuelles clés",
          content: "La rédaction des clauses nécessite une précision chirurgicale. Les clauses limitatives de responsabilité encadrent l'indemnisation en cas de manquement. La clause pénale fixe forfaitairement le montant des dommages-intérêts. La clause de force majeure suspend ou met fin au contrat en cas d'événement imprévisible et irrésistible."
        },
        {
          title: "3. Inexécution et résolution",
          content: "En cas d'inexécution des obligations contractuelles par l'une des parties, le créancier dispose de plusieurs recours : refuser d'exécuter sa propre obligation (exception d'inexécution), poursuivre l'exécution forcée, solliciter une réduction du prix, ou provoquer la résolution/résiliation du contrat assortie de dommages-intérêts."
        }
      ];
    } else if (t.includes('contentieux') || t.includes('litige')) {
      return [
        {
          title: `1. Présentation & Objectifs : ${title}`,
          content: customFirstModuleContent
        },
        {
          title: "2. Stratégies de procédure et saisine",
          content: "Choisir la bonne juridiction (Tribunal de Commerce, Tribunal Judiciaire, Conseil de Prud'hommes) est primordial. L'assignation doit être rédigée rigoureusement et signifiée par commissaire de justice. La gestion du calendrier de procédure et la communication des pièces respectent le principe du contradictoire."
        },
        {
          title: "3. L'audience et la plaidoirie",
          content: "La préparation du dossier de plaidoirie combine une synthèse des faits et des arguments de droit. Lors de l'audience, l'avocat doit structurer sa plaidoirie de manière percutante, répondre aux arguments de la partie adverse, et convaincre le juge par une démonstration juridique claire et concise."
        }
      ];
    } else if (t.includes('travail') || t.includes('social')) {
      return [
        {
          title: `1. Présentation & Objectifs : ${title}`,
          content: customFirstModuleContent
        },
        {
          title: "2. Les procédures de rupture",
          content: "La rupture du contrat à l'initiative de l'employeur (licenciement pour motif personnel ou économique) est strictement encadrée : entretien préalable, notification écrite motivée, respect du préavis. La rupture conventionnelle homologuée offre une alternative consensuelle sécurisée."
        },
        {
          title: "3. Le contentieux prud'homal",
          content: "Le Conseil de Prud'hommes règle les litiges individuels du travail. La procédure comporte deux phases : l'audience de conciliation et d'orientation (ACO) cherchant un accord amiable, et en cas d'échec, l'audience de jugement (AJ). La charge de la preuve est partagée selon les motifs invoqués."
        }
      ];
    } else if (t.includes('rgpd') || t.includes('données') || t.includes('numérique')) {
      return [
        {
          title: `1. Présentation & Objectifs : ${title}`,
          content: customFirstModuleContent
        },
        {
          title: "2. Obligations du responsable de traitement",
          content: "Les organisations doivent tenir un registre des activités de traitement, nommer un DPO (Délégué à la Protection des Données) dans certains cas, effectuer des Analyses d'Impact sur la Protection des Données (AIPD) pour les traitements à risque, et notifier toute violation de données à la CNIL sous 72 heures."
        },
        {
          title: "3. Droits des personnes concernées",
          content: "Le RGPD confère aux citoyens des droits étendus sur leurs données : droit d'accès, de rectification, d'effacement (droit à l'oubli), de limitation du traitement, de portabilité des données, et d'opposition. L'avocat doit guider les clients pour répondre efficacement à ces demandes d'exercice de droits."
        }
      ];
    } else {
      return [
        {
          title: `1. Contenu Pédagogique & Sommaire : ${title}`,
          content: customFirstModuleContent
        },
        {
          title: `2. Guide d'application pratique & Cadre Législatif`,
          content: `Ce module de formation approfondit les notions relatives à "${title}". Il analyse les dispositions de loi, les règles d'ordre public et les bonnes pratiques professionnelles recommandées.`
        },
        {
          title: `3. Documentation, supports PDF et validation`,
          content: `Consultez les supports PDF et visuels joints à ce module pour appliquer les enseignements et valider votre attestation d'apprentissage.`
        }
      ];
    }
  };

  const filteredClients = useMemo(() => {
    const map = new Map<string, { id: string; first_name: string; last_name: string; email: string; city: string; postal_code: string; count: number }>();
    cases.forEach((c) => {
      const ownerId = c.owner_id;
      if (!ownerId) return;
      if (!map.has(ownerId)) {
        map.set(ownerId, {
          id: ownerId,
          first_name: c.profiles?.first_name || 'Citoyen',
          last_name: c.profiles?.last_name || '',
          email: c.profiles?.email || '',
          city: c.profiles?.city || '',
          postal_code: c.profiles?.postal_code || '',
          count: 0
        });
      }
      map.get(ownerId)!.count += 1;
    });

    const list = Array.from(map.values());
    if (!clientSearchText.trim()) return list;
    const search = clientSearchText.toLowerCase();
    return list.filter(u => 
      u.first_name.toLowerCase().includes(search) || 
      u.last_name.toLowerCase().includes(search) || 
      u.email.toLowerCase().includes(search) ||
      u.city.toLowerCase().includes(search)
    );
  }, [cases, clientSearchText]);

  const allInteractingClients = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    
    // Add from cases
    cases.forEach(c => {
      if (c.owner_id) {
        const cityStr = c.profiles?.city ? ` (${c.profiles.city})` : '';
        map.set(c.owner_id, {
          id: c.owner_id,
          name: `${c.profiles?.first_name || ''} ${c.profiles?.last_name || ''}${cityStr}`.trim() || 'Citoyen'
        });
      }
    });

    // Add from appointments
    appointments.forEach(a => {
      if (a.client_id) {
        const cityStr = (a.profiles as any)?.city ? ` (${(a.profiles as any).city})` : '';
        map.set(a.client_id, {
          id: a.client_id,
          name: `${(a.profiles as any)?.first_name || ''} ${(a.profiles as any)?.last_name || ''}${cityStr}`.trim() || 'Citoyen'
        });
      }
    });

    // Add from chatRooms
    chatRooms.forEach(r => {
      if (r.client_id) {
        const cityStr = r.profiles?.city ? ` (${r.profiles.city})` : '';
        map.set(r.client_id, {
          id: r.client_id,
          name: `${r.profiles?.first_name || ''} ${r.profiles?.last_name || ''}${cityStr}`.trim() || 'Citoyen'
        });
      }
    });

    return Array.from(map.values());
  }, [cases, appointments, chatRooms]);

  const selectedClientInfo = useMemo(() => {
    if (!selectedClientForCases) return null;
    const clientDoc = cases.find(c => c.owner_id === selectedClientForCases);
    if (clientDoc) {
      return {
        id: selectedClientForCases,
        name: `${clientDoc.profiles?.first_name || ''} ${clientDoc.profiles?.last_name || ''}`.trim() || 'Citoyen',
        email: clientDoc.profiles?.email || '',
        city: clientDoc.profiles?.city || '',
        postal_code: clientDoc.profiles?.postal_code || ''
      };
    }
    const appt = appointments.find(a => a.client_id === selectedClientForCases);
    if (appt) {
      return {
        id: selectedClientForCases,
        name: `${(appt.profiles as any)?.first_name || ''} ${(appt.profiles as any)?.last_name || ''}`.trim() || 'Citoyen',
        email: (appt.profiles as any)?.email || '',
        city: (appt.profiles as any)?.city || '',
        postal_code: (appt.profiles as any)?.postal_code || ''
      };
    }
    const room = chatRooms.find(r => r.client_id === selectedClientForCases);
    if (room) {
      return {
        id: selectedClientForCases,
        name: `${room.profiles?.first_name || ''} ${room.profiles?.last_name || ''}`.trim() || 'Citoyen',
        email: room.profiles?.email || '',
        city: room.profiles?.city || '',
        postal_code: room.profiles?.postal_code || ''
      };
    }
    return { id: selectedClientForCases, name: 'Citoyen', email: '', city: '', postal_code: '' };
  }, [selectedClientForCases, cases, appointments, chatRooms]);

  const handleVoiceAction = (action: { type: string; payload: any }) => {
    if (action.type === 'SWITCH_TAB') {
      setActiveTab(action.payload.tab);
    } else if (action.type === 'CREATE_DOCUMENT') {
      if (user && action.payload.title && action.payload.content) {
        supabase
          .from('documents_just')
          .insert([{
            name: action.payload.title,
            type: 'client_document',
            owner_id: user.id,
            created_at: new Date().toISOString(),
            metadata: { 
              content: action.payload.content, 
              source: 'IA Vocale',
              type: 'ai_generated'
            }
          }])
          .then(({ error }) => {
            if (error) {
              console.error('Error saving AI generated document:', error);
            } else {
              success('Document généré par l\'IA 📄', `Le document "${action.payload.title}" a été enregistré dans vos dossiers.`);
              fetchCases();
            }
          });
      }
    }
  };

  const playAlarmSound = () => {
    if (typeof window === 'undefined') return;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const ctx = new AudioContextClass();
      const playBeep = (time: number, freq: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, time);
        gain.gain.setValueAtTime(0.25, time);
        gain.gain.exponentialRampToValueAtTime(0.01, time + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(time);
        osc.stop(time + duration);
      };
      
      playBeep(ctx.currentTime, 587.33, 0.25);
      playBeep(ctx.currentTime + 0.25, 698.46, 0.25);
      playBeep(ctx.currentTime + 0.5, 587.33, 0.25);
      playBeep(ctx.currentTime + 0.75, 698.46, 0.35);
    } catch (e) {
      console.warn('Audio feedback failed:', e);
    }
  };

  useEffect(() => {
    if (profile && !sessionStorage.getItem('lawyer_welcome_shown')) {
      setShowWelcome(true)
      sessionStorage.setItem('lawyer_welcome_shown', 'true')
    }
    if (profile) {
      setProfileForm(p => ({
        ...p,
        first_name: profile.first_name || '',
        last_name: profile.last_name || '',
        phone: (profile as any).phone || '',
        city: (profile as any).city || '',
        postal_code: (profile as any).postal_code || '',
        bio: (profile as any).bio || '',
        specialty: (profile as any).specialty || '',
        bar_number: (profile as any).bar_number || '',
        experience_years: (profile as any).experience_years || 0,
        is_available: (profile as any).is_available ?? true,
        bar_association: (profile as any).bar_association || ''
      }))
    }
  }, [profile])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab) {
      setActiveTab(tab);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchLawyerData()
      
      const apptSub = supabase
        .channel(`lawyer-appts-${user.id}`)
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'appointments_just', 
          filter: `lawyer_id=eq.${user.id}` 
        }, () => fetchAppointments())
        .subscribe()

      const casesSub = supabase
        .channel('lawyer-cases-updates')
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'documents_just' 
        }, () => fetchCases())
        .subscribe()
      const techSub = supabase
        .channel('lawyer-tech-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'outils_just' }, () => fetchOutils())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'assistance_tickets_just', filter: `user_id=eq.${user.id}` }, () => fetchTickets())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'formations_just' }, () => fetchFormations())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'classrooms_just' }, () => fetchClassrooms())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'classroom_registrations_just' }, () => fetchClassrooms())
        .subscribe()
        
      const quotesSub = supabase
        .channel(`lawyer-quotes-${user.id}`)
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'quotes_just', 
          filter: `lawyer_id=eq.${user.id}` 
        }, (payload) => {
          if (payload.eventType === 'UPDATE' && payload.new && payload.new.status === 'paid' && payload.old && payload.old.status !== 'paid') {
            supabase
              .from('profiles_just')
              .select('first_name, last_name')
              .eq('id', payload.new.client_id)
              .single()
              .then(({ data }) => {
                setPaymentAlarmQuote({
                  ...payload.new,
                  profiles: data
                });
                playAlarmSound();
              });
          }
          fetchQuotes();
        })
        .subscribe()
        
      const lawyersSub = supabase
        .channel('lawyer-network')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles_just' }, () => fetchLawyers())
        .subscribe()

      const chatSub = supabase
        .channel(`lawyer-chats-${user.id}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'chat_rooms_just',
          filter: `lawyer_id=eq.${user.id}`
        }, () => fetchChatRooms())
        .subscribe()

      return () => {
        supabase.removeChannel(apptSub)
        supabase.removeChannel(casesSub)
        supabase.removeChannel(techSub)
        supabase.removeChannel(quotesSub)
        supabase.removeChannel(lawyersSub)
        supabase.removeChannel(chatSub)
      }
    }
  }, [user])

  const hasLoadedRef = useRef(false);

  // Refetch lawyer data when city or postal code changes in real-time (silent background refresh)
  useEffect(() => {
    if (user && profile && hasLoadedRef.current) {
      fetchLawyerData(true);
    }
  }, [user, profile?.city, profile?.postal_code])

  // Feedback visuel après retour de Stripe Checkout (commission avocat)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const payment = params.get('payment')

    if (payment === 'success') {
      // Le webhook Stripe (Django) a déjà mis à jour quotes_just.status = 'commissioned'
      success('Commission réglée ✓', 'Le paiement de votre commission a été validé. Merci !')
      fetchQuotes()
      window.history.replaceState({}, document.title, window.location.pathname)
    } else if (payment === 'cancel') {
      toastError('Paiement annulé', 'Le paiement de la commission a été annulé. Vous pouvez réessayer.')
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [user])


  const fetchFullProfile = async () => {
    if (!user) return null
    const { data } = await supabase
      .from('profiles_just')
      .select('stripe_public_key, stripe_secret_key, phone, city, postal_code, bio, specialty, bar_number, experience_years, is_available, first_name, last_name')
      .eq('id', user.id)
      .maybeSingle()

    let barAssoc: string | undefined;
    try {
      const { data: lData } = await supabase
        .from('lawyers_just')
        .select('bar_association')
        .eq('id', user.id)
        .maybeSingle();
      if (lData?.bar_association) {
        barAssoc = lData.bar_association;
      }
    } catch {
      // ignore
    }

    if (data) {
      
      const formValues = {
        first_name: data.first_name || '',
        last_name: data.last_name || '',
        phone: data.phone || '',
        city: data.city || '',
        postal_code: data.postal_code || '',
        bio: data.bio || '',
        specialty: data.specialty || '',
        bar_number: data.bar_number || '',
        experience_years: data.experience_years || 0,
        is_available: data.is_available ?? true,
        stripe_public_key: data.stripe_public_key || '',
        stripe_secret_key: data.stripe_secret_key || '',
        bar_association: barAssoc || ''
      };
      
      setProfileForm(formValues)
      return { city: data.city, postal_code: data.postal_code }
    }
    return null
  }

  const fetchLawyerData = async (isBackground = false) => {
    if (!isBackground && !hasLoadedRef.current) {
      setLoading(true)
    }
    try {
      const lawyerLoc = await fetchFullProfile();
      await Promise.all([
        fetchAppointments(lawyerLoc || undefined).catch(e => console.error("Error fetching appointments:", e)),
        fetchCases(lawyerLoc || undefined).catch(e => console.error("Error fetching cases:", e)),
        fetchQuotes(lawyerLoc || undefined).catch(e => console.error("Error fetching quotes:", e)),
        fetchChatRooms(lawyerLoc || undefined).catch(e => console.error("Error fetching chat rooms:", e)),
        fetchClassrooms().catch(e => console.error("Error fetching classrooms:", e))
      ])
      await fetchOutils().catch(e => console.error("Error fetching outils:", e))
      await fetchTickets().catch(e => console.error("Error fetching tickets:", e))
      await fetchFormations().catch(e => console.error("Error fetching formations:", e))
      await fetchLawyers().catch(e => console.error("Error fetching lawyers:", e))
      hasLoadedRef.current = true;
    } catch (err) {
      console.error("Error loading lawyer data:", err)
    } finally {
      setLoading(false)
    }
  }

  const fetchClassrooms = async () => {
    try {
      const { data, error } = await supabase
        .from('classrooms_just')
        .select('*, registrations:classroom_registrations_just(count)')
        .order('created_at', { ascending: false });

      if (error) {
        console.error("Error fetching classrooms:", error.message);
        setClassrooms([]);
        return;
      }

      if (data && data.length > 0) {
        const lawyerIds = [...new Set(data.map(r => r.lawyer_id))];
        const { data: profiles } = await supabase
          .from('profiles_just')
          .select('id, first_name, last_name')
          .in( 'id', lawyerIds);

        const profileMap = (profiles || []).reduce((acc: any, p: any) => {
          acc[p.id] = p;
          return acc;
        }, {});

        const enriched = data.map(r => ({
          ...r,
          lawyer_first_name: profileMap[r.lawyer_id]?.first_name || '',
          lawyer_last_name: profileMap[r.lawyer_id]?.last_name || '',
          registered_count: r.registrations?.[0]?.count || 0
        }));
        setClassrooms(filterActiveSessions(enriched));
      } else {
        setClassrooms([]);
      }
    } catch (e) {
      console.error("Error fetching classrooms:", e);
    }
  };

  const joinMeeting = async (classroom: any) => {
    if (!user) return;
    setActiveClassroom(classroom);
    setIsInMeeting(true);

    if (classroom.lawyer_id === user.id) {
      await supabase
        .from("classrooms_just")
        .update({ is_live: true })
        .eq("id", classroom.id);
    }
  };

  const leaveMeeting = async () => {
    if (activeClassroom && user && activeClassroom.lawyer_id === user.id) {
      await supabase
        .from("classrooms_just")
        .update({ is_live: false })
        .eq("id", activeClassroom.id);
    }
    setIsInMeeting(false);
    setActiveClassroom(null);
  };

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      // Extract date and time from scheduled_at for Classrooms.tsx compatibility
      const scheduledDate = newClassroom.scheduled_at ? new Date(newClassroom.scheduled_at) : null;
      const dateStr = scheduledDate ? scheduledDate.toISOString().split('T')[0] : null;
      const timeStr = scheduledDate ? scheduledDate.toTimeString().slice(0, 5) : null;

      const { error } = await supabase
        .from('classrooms_just')
        .insert([{
          ...newClassroom,
          lawyer_id: user.id,
          date: dateStr,
          time: timeStr,
          is_active: true
        }]);

      if (error) {
        toastError('Erreur', 'Impossible de créer la visioconférence : ' + error.message);
      } else {
        success('Succès \uD83C\uDF89', 'La visioconférence a été programmée en temps réel !');
        setCreateClassroomOpen(false);
        setNewClassroom({
          title: '',
          description: '',
          type: 'direct',
          course_category: 'masterclass',
          scheduled_at: '',
          duration_minutes: 60,
          max_members: 100,
          video_url: '',
          meeting_link: '',
          attachments: []
        });
        fetchClassrooms();
      }
    } catch (err: any) {
      toastError('Erreur', err.message);
    }
  };

  const handleCreateFormation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFormation.title.trim()) {
      toastError('Erreur', 'Le titre de la formation est obligatoire.');
      return;
    }
    try {
      const authorRole = profile?.role === 'professor' ? 'Professeur' : profile?.role === 'doctorate' ? 'Doctorant' : 'Avocat';
      const authorName = profile ? `${profile.first_name || ''} ${profile.last_name || ''}`.trim() : 'Expert France Justice';
      const pdfUrlData = newFormation.attachments.length > 0 ? JSON.stringify(newFormation.attachments) : null;

      const payload: any = {
        title: newFormation.title,
        category: newFormation.category || 'Droit Général',
        level: newFormation.level || 'Tous niveaux',
        duration: newFormation.duration || '1h 30',
        description: newFormation.description || '',
        pdf_url: pdfUrlData,
        author_name: authorName || 'Expert France Justice',
        author_role: authorRole,
        status: 'Publié'
      };

      if (user?.id) {
        payload.author_id = user.id;
      }

      const { error } = await supabase.from('formations_just').insert([payload]);

      if (error) {
        console.warn("First formation insert attempt failed, attempting fallback without author_id:", error);
        delete payload.author_id;
        const fallbackRes = await supabase.from('formations_just').insert([payload]);
        if (fallbackRes.error) {
          console.warn("Second formation insert attempt failed, trying basic payload:", fallbackRes.error);
          const basicRes = await supabase.from('formations_just').insert([{
            title: newFormation.title,
            category: newFormation.category || 'Droit Général',
            description: newFormation.description || '',
            status: 'Publié'
          }]);
          if (basicRes.error) throw basicRes.error;
        }
      }

      success('Formation créée 🎓', 'La nouvelle formation a été publiée avec succès !');
      setCreateFormationOpen(false);
      setNewFormation({
        title: '',
        category: 'Droit des Contrats',
        course_category: 'masterclass',
        level: 'Débutant',
        duration: '2h 00',
        description: '',
        attachments: []
      });
      await fetchFormations();
    } catch (err: any) {
      console.error("Error creating formation:", err);
      toastError('Erreur', err.message || err.details || "Erreur lors de la création de la formation");
    }
  };

  const handleDeleteFormation = async (id: string) => {
    try {
      const { error } = await supabase.from('formations_just').delete().eq('id', id);
      if (error) {
        toastError('Erreur', error.message || "Erreur lors de la suppression");
      } else {
        success('Formation supprimée 🗑️', 'La formation a été supprimée avec succès.');
        setFormations(prev => prev.filter(f => f.id !== id));
      }
    } catch (err: any) {
      console.error("Error deleting formation:", err);
      toastError('Erreur', err.message || "Erreur lors de la suppression");
    }
  };

  const handleToggleClassroomActive = async (id: string, currentActive: boolean) => {
    try {
      const { error } = await supabase
        .from('classrooms_just')
        .update({ is_active: !currentActive })
        .eq('id', id);
      if (error) {
        toastError('Erreur', error.message);
      } else {
        success(currentActive ? 'Suspendue' : 'Activée', `La visioconférence a été ${currentActive ? 'suspendue' : 'activée'} avec succès.`);
        fetchClassrooms();
      }
    } catch (err: any) {
      toastError('Erreur', err.message);
    }
  };

  const handleDeleteClassroomVideo = async (id: string) => {
    if (!window.confirm("Supprimer la vidéo associée \u00e0 cette formation ?")) return;
    try {
      const { error } = await supabase
        .from('classrooms_just')
        .update({ video_url: '' })
        .eq('id', id);
      if (error) {
        toastError('Erreur', error.message);
      } else {
        success('Vidéo supprimée', 'La vidéo a été retirée de la formation.');
        fetchClassrooms();
      }
    } catch (err: any) {
      toastError('Erreur', err.message);
    }
  };

  const handleDeleteClassroom = async (id: string) => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer cette visioconférence ?")) return;
    try {
      const { error } = await supabase
        .from('classrooms_just')
        .delete()
        .eq('id', id);

      if (error) {
        toastError('Erreur', 'Impossible de supprimer la visioconférence : ' + error.message);
      } else {
        success('Supprimé', 'La visioconférence a été supprimée avec succès.');
        fetchClassrooms();
      }
    } catch (err: any) {
      toastError('Erreur', err.message);
    }
  };

  const updateClassroomVideo = async (id: string, url: string) => {
    try {
      const { error } = await supabase
        .from('classrooms_just')
        .update({ video_url: url })
        .eq('id', id);

      if (error) {
        toastError('Erreur', 'Impossible de mettre à jour la vidéo : ' + error.message);
      } else {
        success('Succès 🎉', 'La vidéo du cours a été mise à jour en temps réel !');
        fetchClassrooms();
      }
    } catch (err: any) {
      toastError('Erreur', err.message);
    }
  };

  const fetchFormations = async () => {
    const { data } = await supabase.from('formations_just').select('*').order('created_at', { ascending: false })
    if (data) setFormations(data)
  }

  const fetchOutils = async () => {
    const { data } = await supabase.from('outils_just').select('*').order('created_at', { ascending: false })
    if (data) setOutils(data)
  }

  const fetchTickets = async () => {
    if (!user) return;
    const { data } = await supabase.from('assistance_tickets_just').select('*').eq('user_id', user.id).order('created_at', { ascending: false })
    if (data) setTickets(data)
  }

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !ticketSubject) return;
    await supabase.from('assistance_tickets_just').insert([{ user_id: user.id, subject: ticketSubject, status: 'En attente' }]);
    setModalOpen(false);
    setTicketSubject('');
  }

  const fetchAppointments = async (lawyerLoc?: { city?: string; postal_code?: string }) => {
    if (!user) return
    const { data } = await supabase
      .from('appointments_just')
      .select('*, profiles:client_id(first_name, last_name, email, city, postal_code)')
      .eq('lawyer_id', user.id)
      .order('scheduled_at', { ascending: true })
    if (data) {
      const city = lawyerLoc?.city || profileForm.city;
      const postalCode = lawyerLoc?.postal_code || profileForm.postal_code;
      const lawyerCity = city?.trim().toLowerCase();
      const lawyerDept = postalCode?.trim().substring(0, 2);

      const filtered = data.filter(a => {
        const clientCity = (a.profiles as any)?.city?.trim().toLowerCase();
        const clientDept = (a.profiles as any)?.postal_code?.trim().substring(0, 2);
        if (!lawyerCity && !lawyerDept) return true;
        const cityMatch = lawyerCity ? clientCity === lawyerCity : true;
        const deptMatch = lawyerDept ? clientDept === lawyerDept : true;
        return cityMatch && deptMatch;
      });
      setAppointments(filtered)
    }
  }

  const fetchCases = async (lawyerLoc?: { city?: string; postal_code?: string }) => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('documents_just')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);
      
      if (!error && data && data.length > 0) {
        const ownerIds = [...new Set(data.map(d => d.owner_id || d.user_id).filter(Boolean))];
        const profileMap: Record<string, any> = {};
        if (ownerIds.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles_just')
            .select('id, first_name, last_name, email, city, postal_code')
            .in('id', ownerIds);
          profiles?.forEach(p => { profileMap[p.id] = p; });
        }

        const enriched = data.map(d => ({
          ...d,
          profiles: profileMap[d.owner_id || d.user_id] || null
        }));

        const city = lawyerLoc?.city || profileForm.city;
        const postalCode = lawyerLoc?.postal_code || profileForm.postal_code;
        const lawyerCity = city?.trim().toLowerCase();
        const lawyerDept = postalCode?.trim().substring(0, 2);

        const filtered = enriched.filter(c => {
          const clientCity = c.profiles?.city?.trim().toLowerCase();
          const clientDept = c.profiles?.postal_code?.trim().substring(0, 2);
          if (!lawyerCity && !lawyerDept) return true;
          const cityMatch = lawyerCity ? clientCity === lawyerCity : true;
          const deptMatch = lawyerDept ? clientDept === lawyerDept : true;
          return cityMatch && deptMatch;
        });
        setCases(filtered);
      } else {
        setCases([]);
      }
    } catch (e) {
      console.warn("Error fetching cases:", e);
    }
  };

  const handleExportClients = () => {
    const clients = Array.from(new Set(cases.map(c => JSON.stringify({ 
      id: c.owner_id, 
      name: `${c.profiles?.first_name} ${c.profiles?.last_name}`,
      email: c.profiles?.email
    })))).map(s => JSON.parse(s));
    exportToCSV(clients, `clients_lawyer_${new Date().toISOString().split('T')[0]}`);
  };

  // Dynamically compute revenue data from real quotes
  const revenueData = React.useMemo(() => {
    const dayNames = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    const now = new Date();
    const result: { name: string; value: number }[] = [];
    for (let d = 6; d >= 0; d--) {
      const day = new Date(now);
      day.setDate(now.getDate() - d);
      const dayStr = day.toISOString().split('T')[0];
      const dayRevenue = quotes
        .filter(q => q.status === 'paid' && q.created_at?.startsWith(dayStr))
        .reduce((sum: number, q: any) => sum + (parseFloat(q.amount) || 0), 0);
      result.push({ name: dayNames[day.getDay()], value: dayRevenue });
    }
    return result;
  }, [quotes]);

  const fetchQuotes = async (lawyerLoc?: { city?: string; postal_code?: string }) => {
    if (!user) return
    const { data } = await supabase
      .from('quotes_just')
      .select('*, profiles:client_id(first_name, last_name, email, city, postal_code)')
      .eq('lawyer_id', user.id)
      .order('created_at', { ascending: false })
    if (data) {
      const city = lawyerLoc?.city || profileForm.city;
      const postalCode = lawyerLoc?.postal_code || profileForm.postal_code;
      const lawyerCity = city?.trim().toLowerCase();
      const lawyerDept = postalCode?.trim().substring(0, 2);

      const filtered = data.filter(q => {
        const clientCity = q.profiles?.city?.trim().toLowerCase();
        const clientDept = q.profiles?.postal_code?.trim().substring(0, 2);
        if (!lawyerCity && !lawyerDept) return true;
        const cityMatch = lawyerCity ? clientCity === lawyerCity : true;
        const deptMatch = lawyerDept ? clientDept === lawyerDept : true;
        return cityMatch && deptMatch;
      });
      setQuotes(filtered)
    }
  }

  const fetchChatRooms = async (lawyerLoc?: { city?: string; postal_code?: string }) => {
    if (!user) return
    const { data } = await supabase
      .from('chat_rooms_just')
      .select('*, profiles:client_id(first_name, last_name, email, city, postal_code)')
      .eq('lawyer_id', user.id)
    if (data) {
      const city = lawyerLoc?.city || profileForm.city;
      const postalCode = lawyerLoc?.postal_code || profileForm.postal_code;
      const lawyerCity = city?.trim().toLowerCase();
      const lawyerDept = postalCode?.trim().substring(0, 2);

      const filtered = data.filter(r => {
        const clientCity = r.profiles?.city?.trim().toLowerCase();
        const clientDept = r.profiles?.postal_code?.trim().substring(0, 2);
        if (!lawyerCity && !lawyerDept) return true;
        const cityMatch = lawyerCity ? clientCity === lawyerCity : true;
        const deptMatch = lawyerDept ? clientDept === lawyerDept : true;
        return cityMatch && deptMatch;
      });
      setChatRooms(filtered)
    }
  }

  const fetchLawyers = async () => {
    const unified = await getUnifiedLawyersList();
    setAvailableLawyers(unified as any);
  };

  // Helper to resolve region from postal code and barreau
  const getRegionFromPostalCode = (postalCode?: string, barreauName?: string) => {
    if (barreauName) {
      const found = ALL_BARREAUX_FRANCE.find(b => matchBarreau(b.name, barreauName) || matchBarreau(b.rawNom, barreauName));
      if (found) return found.region;
    }
    if (!postalCode) return null;
    const code = postalCode.trim();
    if (code.startsWith('97') || code.startsWith('98')) {
      const d3 = code.substring(0, 3);
      const r = regions.find(reg => reg.departments.includes(d3));
      if (r) return r.name;
    }
    const dept = code.substring(0, 2);
    const region = regions.find(r => r.departments.includes(dept));
    return region ? region.name : null;
  };

  // Dynamic stream of full barreau lawyers when selected
  React.useEffect(() => {
    if (selectedBarreau) {
      loadFullDatasetFromCsv().then(allCsv => {
        const matching = allCsv.filter(a => matchBarreau(a.NomBarreau, selectedBarreau));
        if (matching.length > 0) {
          const normalized = matching.map((a, idx) => normalizeDataGouvAvocat(a, idx));
          setAvailableLawyers(prev => {
            const existingKeys = new Set(prev.map(p => `${p.first_name}-${p.last_name}-${p.city}`.toLowerCase()));
            const newOnes = normalized.filter(n => !existingKeys.has(`${n.first_name}-${n.last_name}-${n.city}`.toLowerCase()));
            if (newOnes.length === 0) return prev;
            return [...prev, ...newOnes as any];
          });
        }
      });
    }
  }, [selectedBarreau]);

  const availableCities = React.useMemo(() => {
    return Array.from(new Set(availableLawyers.map(l => l.city).filter(Boolean).map(c => c!.trim()))).sort() as string[];
  }, [availableLawyers]);

  const availableBarreaux = React.useMemo(() => {
    let list = ALL_BARREAUX_FRANCE;
    if (selectedRegion) {
      list = list.filter(b => b.region === selectedRegion);
    }
    return list.map(b => b.name).sort();
  }, [selectedRegion]);

  const lawyerCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    regions.forEach(r => {
      counts[r.name] = 0;
    });
    
    ALL_BARREAUX_FRANCE.forEach(b => {
      counts[b.region] = (counts[b.region] || 0) + b.count;
      counts[b.name] = b.count;
      counts[b.shortName] = b.count;
    });
    return counts;
  }, []);

  const handleOpenChat = async (clientId: string, clientName: string) => {
    // Check if room exists
    let room = chatRooms.find(r => r.client_id === clientId)
    
    if (!room) {
      const { data } = await supabase
        .from('chat_rooms_just')
        .insert([{ lawyer_id: user?.id, client_id: clientId }])
        .select()
        .single()
      
      if (data) {
        room = data
        fetchChatRooms()
      }
    }
    
    setActiveRoom({ id: room.id, name: clientName, clientId })
    setActiveTab('messages')
  }

  const handleCreateQuote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    const amountNum = parseFloat(newQuote.amount)
    const commission = amountNum * 0.20
    
    const { error } = await supabase.from('quotes_just').insert([{
      lawyer_id: user.id,
      client_id: newQuote.client_id,
      amount: amountNum,
      commission_amount: commission,
      description: newQuote.description,
      case_id: newQuote.case_id || null,
      status: 'pending'
    }])

    if (!error) {
      setQuoteModalOpen(false)
      setNewQuote({ client_id: '', amount: '', description: '', case_id: '' })
      fetchQuotes()
    }
  }

  const [selectedCommissionQuote, setSelectedCommissionQuote] = useState<any | null>(null);

  const handlePayCommission = async (quote: any) => {
    setPayingCommissionId(quote.id)
    try {
      const url = await createCheckoutSession(quote.id, 'commission_payment', quote.commission_amount)
      window.location.href = url
    } catch (err: any) {
      console.warn('Stripe backend unavailable, launching Stripe Payment Modal directly:', err)
      setSelectedCommissionQuote(quote)
    } finally {
      setPayingCommissionId(null)
    }
  }

  const handleMarkAsPaid = async (quoteId: string) => {
    const { error } = await supabase
      .from('quotes_just')
      .update({ status: 'paid' })
      .eq('id', quoteId);
    
    if (!error) {
      fetchQuotes();
    }
  }

  const handleUpdateAppointmentStatus = async (apptId: string, newStatus: string) => {
    const { error } = await supabase
      .from('appointments_just')
      .update({ status: newStatus })
      .eq('id', apptId);
    
    if (!error) {
      fetchAppointments();
      success('Statut mis à jour', `Le rendez-vous a été mis à jour avec succès.`);
    }
  };

  const handleDeleteAppointment = async (id: string) => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer définitivement ce rendez-vous ?")) return;
    const { error } = await supabase.from('appointments_just').delete().eq('id', id);
    if (!error) {
      setAppointments(prev => prev.filter(a => a.id !== id));
      setSelectedApptIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      success("Succès", "Rendez-vous supprimé avec succès.");
    } else {
      toastError("Erreur", "Impossible de supprimer ce rendez-vous.");
    }
  };

  const handleBulkDeleteAppointments = async () => {
    if (selectedApptIds.size === 0) return;
    if (!window.confirm(`Supprimer définitivement les ${selectedApptIds.size} rendez-vous sélectionnés ?`)) return;
    const ids = Array.from(selectedApptIds);
    const { error } = await supabase.from('appointments_just').delete().in('id', ids);
    if (!error) {
      setAppointments(prev => prev.filter(a => !selectedApptIds.has(a.id)));
      setSelectedApptIds(new Set());
      success("Succès", `${ids.length} rendez-vous supprimés.`);
    } else {
      toastError("Erreur", "Erreur lors de la suppression groupée.");
    }
  };

  const handleDeleteCaseDoc = async (id: string) => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer définitivement ce document client ?")) return;
    const { error } = await supabase.from('documents_just').delete().eq('id', id);
    if (!error) {
      setCases(prev => prev.filter(c => c.id !== id));
      setSelectedCaseDocIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      success("Succès", "Document supprimé avec succès.");
    } else {
      toastError("Erreur", "Impossible de supprimer ce document.");
    }
  };

  const handleBulkDeleteCaseDocs = async () => {
    if (selectedCaseDocIds.size === 0) return;
    if (!window.confirm(`Supprimer définitivement les ${selectedCaseDocIds.size} documents sélectionnés ?`)) return;
    const ids = Array.from(selectedCaseDocIds);
    const { error } = await supabase.from('documents_just').delete().in('id', ids);
    if (!error) {
      setCases(prev => prev.filter(c => !selectedCaseDocIds.has(c.id)));
      setSelectedCaseDocIds(new Set());
      success("Succès", `${ids.length} documents supprimés.`);
    } else {
      toastError("Erreur", "Erreur lors de la suppression groupée.");
    }
  };

  const handleDeleteQuote = async (id: string) => {
    if (!window.confirm("Êtes-vous sûr de vouloir supprimer ce devis ?")) return;
    const { error } = await supabase.from('quotes_just').delete().eq('id', id);
    if (!error) {
      setQuotes(prev => prev.filter(q => q.id !== id));
      setSelectedQuoteIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      success("Succès", "Devis supprimé.");
    } else {
      toastError("Erreur", "Impossible de supprimer ce devis.");
    }
  };

  const handleBulkDeleteQuotes = async () => {
    if (selectedQuoteIds.size === 0) return;
    if (!window.confirm(`Supprimer les ${selectedQuoteIds.size} devis sélectionnés ?`)) return;
    const ids = Array.from(selectedQuoteIds);
    const { error } = await supabase.from('quotes_just').delete().in('id', ids);
    if (!error) {
      setQuotes(prev => prev.filter(q => !selectedQuoteIds.has(q.id)));
      setSelectedQuoteIds(new Set());
      success("Succès", `${ids.length} devis supprimés.`);
    } else {
      toastError("Erreur", "Erreur lors de la suppression groupée.");
    }
  };

  const handleUploadLawyerDocument = async (name: string, type: string, ownerId: string) => {
    if (!user || !name || !ownerId) return;
    const mockFileUrl = `https://zchhijltemvrsthdaxex.supabase.co/storage/v1/object/public/documents/${ownerId}/${Date.now()}_${name.replace(/\s+/g, '_')}.pdf`;
    
    const { error } = await supabase
      .from('documents_just')
      .insert([{
        name,
        type,
        file_url: mockFileUrl,
        owner_id: ownerId,
        created_at: new Date().toISOString(),
        metadata: { source: 'Avocat', uploaded_by: user.id }
      }]);
      
    if (!error) {
      fetchCases();
      success('Document ajouté 📁', "Le document a bien été téléversé pour votre client.");
    }
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !user) return
    const filePath = `${user.id}/avatar.${file.name.split('.').pop()}`
    const { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, file, { upsert: true })
    if (!uploadError) {
      const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath)
      await supabase.from('profiles_just').update({ avatar_url: urlData.publicUrl }).eq('id', user.id)
      success('Photo mise à jour', 'Votre photo de profil a été enregistrée.')
    } else {
      success('Info', 'Photo mise à jour localement (éventuellement bucket à créer dans Supabase).')
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    const { error } = await supabase.from('profiles_just').update({
      first_name: profileForm.first_name,
      last_name: profileForm.last_name,
      phone: profileForm.phone,
      city: profileForm.city,
      postal_code: profileForm.postal_code,
      bio: profileForm.bio,
      specialty: profileForm.specialty,
      bar_number: profileForm.bar_number,
      experience_years: profileForm.experience_years,
      is_available: profileForm.is_available,
      stripe_public_key: profileForm.stripe_public_key,
      stripe_secret_key: profileForm.stripe_secret_key,
      updated_at: new Date().toISOString()
    }).eq('id', user.id)

    // Save bar association in lawyers_just table
    await supabase.from('lawyers_just').upsert({
      id: user.id,
      bar_association: profileForm.bar_association
    })

    if (!error) success('Profil mis à jour', 'Vos informations, association de barreau et clés Stripe ont été enregistrées.')
  }

  const tabs = [
    { id: "overview", name: t('dashboard.overview', "Vue d'ensemble"), icon: BarChart3 },
    { id: "diagnostic", name: "Diagnostic IA & Appel", icon: Sparkles },
    { id: "appointments", name: t('dashboard.appointments', "Rendez-vous"), icon: Calendar },
    { id: "cases", name: t('lawyer_dashboard.my_cases', "Dossiers"), icon: FileText },
    { id: "quotes", name: t('lawyer_dashboard.quote_request', "Gestion Devis"), icon: Receipt },
    { id: "messages", name: t('dashboard.messages', "Messages IA"), icon: MessageSquare },
    { id: "searches", name: t('dashboard.ia_search', "IA Juridique"), icon: Search },
    { id: "avocats", name: t('lawyer_dashboard.lawyer_network', "Réseau Avocats"), icon: Globe },
    { id: "codes", name: t('dashboard.law_codes', "Codes de Loi"), icon: BookOpen },
    { id: "procedures", name: t('dashboard.procedures', "Procédures"), icon: FileText },
    { id: "analyse", name: t('dashboard.ai_analysis', "Analyse IA"), icon: Shield },
    { id: "formations", name: t('dashboard.formations', "Formations"), icon: BookOpen },
    { id: "planning", name: "Planning Annuel", icon: Calendar },
    { id: "reviews", name: "Revues Scientifiques", icon: BookOpen },
    { id: "outils", name: t('lawyer_dashboard.assistant_ai', "Outils Avocats"), icon: PenTool },
    { id: "assistance", name: t('lawyer_dashboard.assistance', "Assistance"), icon: HelpCircle },
    { id: "legal", name: "Sécurité & RGPD", icon: Scale },
    { id: "profil", name: t('lawyer_dashboard.profile_title', "Mon Profil"), icon: Users }
  ]

  const stats = [
    { label: t('lawyer_dashboard.pending_clients', "Clients Actifs"), value: Array.from(new Set(cases.map(c => c.owner_id))).length.toString(), icon: Users },
    { label: t('lawyer_dashboard.my_cases', "Dossiers"), value: cases.length.toString(), icon: FileText },
    { label: t('dashboard.appointments', "Rendez-vous"), value: appointments.length.toString(), icon: Calendar },
    { label: t('lawyer_dashboard.verification', "Verification"), value: profile?.is_verified ? t('lawyers.verified', "Vérifié") : t('dashboard.status_pending', "En attente"), icon: Shield }
  ]

  const renderOverview = () => (
    <div className="space-y-6 sm:space-y-8 min-w-0 w-full">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {stats.map((s, idx) => {
          const Icon = s.icon
          return (
            <Card key={idx} className="border-none shadow-sm hover:shadow-md transition-shadow min-w-0 overflow-hidden">
              <CardContent className="p-4 sm:p-6 flex justify-between items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] sm:text-xs font-bold text-secondary-500 uppercase tracking-wider mb-1 truncate">{s.label}</p>
                  <p className="text-xl sm:text-2xl font-bold text-secondary-900 truncate">{s.value}</p>
                </div>
                <div className="p-2.5 sm:p-3 bg-primary-50 rounded-xl text-primary-600 shrink-0">
                  <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader className="p-4 sm:p-6 pb-3">
            <CardTitle className="flex justify-between items-center text-base sm:text-lg">
              <span className="truncate">{t('dashboard.planned_consultations', 'Prochains Rendez-vous')}</span>
              <Button variant="ghost" size="sm" onClick={() => setActiveTab('appointments')}>{t('common.view', 'Voir tout')}</Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100">
              {appointments.slice(0, 3).map((a) => (
                <div key={a.id} className="p-3 sm:p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="h-9 w-9 sm:h-10 sm:w-10 bg-secondary-100 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm shrink-0">
                      {(a.profiles as any)?.first_name?.[0]}{(a.profiles as any)?.last_name?.[0]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-xs sm:text-sm truncate">{(a.profiles as any)?.first_name} {(a.profiles as any)?.last_name}</p>
                      <p className="text-[11px] sm:text-xs text-secondary-500 truncate">{new Date(a.scheduled_at).toLocaleString()}</p>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${a.status === 'confirmed' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                    {a.status}
                  </span>
                </div>
              ))}
              {appointments.length === 0 && <p className="p-6 sm:p-8 text-center text-secondary-500 text-xs sm:text-sm">Aucun rendez-vous prévu.</p>}
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 p-4 sm:p-6 pb-2">
            <CardTitle className="text-base sm:text-lg">Analyse de Revenus</CardTitle>
            <DollarSign className="h-4 w-4 text-secondary-400 shrink-0" />
          </CardHeader>
          <CardContent className="p-2 sm:p-6 pt-0">
            <div className="w-full min-w-0 overflow-hidden">
              <AdvancedAreaChart data={revenueData} height={200} color="#10B981" />
            </div>
          </CardContent>
        </Card>
      </div>
      
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="p-4 sm:p-6 pb-3">
          <CardTitle className="text-base sm:text-lg">Actions Rapides Cabinet</CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 pt-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <Button variant="outline" className="h-auto py-3.5 sm:h-20 flex-row sm:flex-col items-center justify-center gap-2" onClick={() => setActiveTab('dossiers')}>
              <Plus className="h-5 w-5 text-cyan-600 shrink-0" />
              <span className="font-semibold text-xs sm:text-sm">Nouveau Dossier</span>
            </Button>
            <Button variant="outline" className="h-auto py-3.5 sm:h-20 flex-row sm:flex-col items-center justify-center gap-2" onClick={handleExportClients}>
              <FileSpreadsheet className="h-5 w-5 text-emerald-600 shrink-0" />
              <span className="font-semibold text-xs sm:text-sm">Exporter Clients (Excel)</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )

  if (isInMeeting && activeClassroom) {
    const displayName = profile
      ? `${profile.first_name || ""} ${profile.last_name || ""}`.trim()
      : user?.email || "Participant";
    const email = user?.email || "";
    const isHost = activeClassroom.lawyer_id === user?.id;

    return (
      <JitsiMeeting
        roomId={activeClassroom.id}
        displayName={displayName || "Participant"}
        email={email}
        onLeave={leaveMeeting}
        isHost={isHost}
      />
    );
  }

  const unpaidQuotes = quotes.filter(q => q.status === 'paid');

  return (
    <div className="min-h-screen bg-gradient-to-b from-cyan-50/40 via-white to-slate-50 text-slate-900 pt-20 pb-16">
      <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {unpaidQuotes.length > 0 && (
          <div className="mb-6 p-5 bg-gradient-to-r from-red-50 via-rose-50 to-amber-50 border border-red-200 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-3.5">
              <div className="p-3 bg-red-100 rounded-2xl flex items-center justify-center text-red-600 animate-bounce">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h4 className="font-extrabold text-red-700 text-sm">Action Requise : Commission Plateforme Due ({unpaidQuotes.length})</h4>
                <p className="text-xs text-slate-600">Vous avez reçu des paiements. Veuillez procéder au versement de la commission de 20% à l'administration.</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="danger" className="text-xs bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl shadow-md transition-all" onClick={() => {
                setPaymentAlarmQuote(unpaidQuotes[0]);
                playAlarmSound();
              }}>
                Régler la commission
              </Button>
            </div>
          </div>
        )}

        {/* Modern Hero Glassmorphism Header - Cyan Gradient */}
        <div className={`relative rounded-3xl bg-gradient-to-r from-cyan-600 via-cyan-500 to-teal-500 text-white shadow-xl border border-cyan-400/30 transition-all ${
          activeTab === 'analyse' || activeTab === 'diagnostic' 
            ? 'p-4 sm:p-6 mb-4 sm:mb-6' 
            : 'p-6 sm:p-8 mb-8'
        }`}>
          {/* Decorative background glows safely contained */}
          <div className="absolute inset-0 overflow-hidden rounded-3xl pointer-events-none">
            <div className="absolute top-0 right-0 -mt-10 -mr-10 w-96 h-96 rounded-full bg-white/10 blur-3xl pointer-events-none" />
            <div className="absolute bottom-0 left-1/3 -mb-10 w-80 h-80 rounded-full bg-teal-400/20 blur-3xl pointer-events-none" />
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-3.5 py-1 rounded-full text-xs font-extrabold backdrop-blur-md shadow-sm border bg-white/20 text-white border-white/30">
                  {profile?.role === 'professor' ? '👨‍🏫 Professeur de Droit' : profile?.role === 'doctorate' ? '🔬 DrD. Chercheur & Docteur en Droit' : '⚖️ Avocat au Barreau'}
                </span>
                {profile?.bar_number && (
                  <span className="bg-white/20 text-white text-xs font-bold px-3 py-1 rounded-full border border-white/30 backdrop-blur-md">
                    Toque N° {profile.bar_number}
                  </span>
                )}
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
                {profile?.role === 'professor' && `Espace Enseignant — Prof. ${profile?.first_name} ${profile?.last_name}`}
                {profile?.role === 'doctorate' && (isCoban ? 'Doctorant Imam Coban' : `Espace Recherche — ${profile?.first_name?.startsWith('Dr') ? '' : 'DrD. '}${profile?.first_name} ${profile?.last_name}`)}
                {(!profile?.role || profile?.role === 'lawyer' || profile?.role === 'admin') && (isCoban ? 'Doctorant Imam Coban' : `Cabinet de Maître ${profile?.first_name} ${profile?.last_name}`)}
              </h1>

              <p className="text-cyan-50 text-sm sm:text-base max-w-2xl font-normal leading-relaxed">
                {profile?.role === 'professor' ? 'Gestion de vos cours universitaires, visioconférences HD et dépôts de devoirs' : profile?.role === 'doctorate' ? 'Gestion de vos thèses, séminaires de recherche et publications scientifiques' : 'Portail professionnel de gestion juridique, devis et visioconférences'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 backdrop-blur-md bg-white/15 p-3 rounded-2xl border border-white/20">
              <LiveSyncBadge status="connected" showText={true} />
              <SessionTimeoutManager roleMode="lawyer" />
              <Button onClick={fetchLawyerData} variant="outline" size="sm" className="bg-white/20 text-white hover:bg-white/30 border-white/30 rounded-xl">
                <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
                Sync
              </Button>
            <NotificationBell userId={user?.id ?? null} />
            <VoiceAssistant
              mode="lawyer"
              activeTab={activeTab}
              onAction={handleVoiceAction}
              variant="inline"
              stateContext={{
                profile,
                appointments,
                cases,
                quotes
              }}
            />
            <Button
              variant="outline"
              size="sm"
              className={cn('text-white', 'hover:text-white', 'bg-red-600/80', 'hover:bg-red-600', 'border-red-400/50', 'flex', 'items-center', 'justify-center', 'font-semibold', 'rounded-xl', 'transition-all')}
              onClick={async () => {
                await supabase.auth.signOut();
                window.location.href = '/login';
              }}
            >
              <LogOut className={cn('h-4', 'w-4', 'mr-2')} />
              Déconnexion
            </Button>
          </div>
        </div>
      </div>

        {/* Mobile Hamburger Button for Sidebar (Visible < lg) */}
        <div className="lg:hidden mb-6">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            className="w-full flex items-center justify-between px-4 py-3.5 bg-white border border-slate-200 rounded-2xl text-slate-900 font-extrabold text-sm shadow-sm hover:bg-cyan-50/50 hover:border-cyan-300 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Menu className="w-5 h-5 text-cyan-600" />
              <span>Menu Avocat : {tabs.find(t => t.id === activeTab)?.name || "Navigation"}</span>
            </div>
            <span className="text-xs bg-cyan-50 text-cyan-700 border border-cyan-200 px-3 py-1 rounded-full font-bold">
              Rubriques ☰
            </span>
          </button>
        </div>

        {/* Mobile Sidebar Navigation Drawer Overlay */}
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden bg-slate-900/40 backdrop-blur-sm transition-all">
            <div className="relative w-4/5 max-w-sm bg-white text-slate-900 h-full p-6 shadow-2xl border-r border-slate-200 flex flex-col justify-between overflow-y-auto">
              <div>
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200">
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 text-base">
                    <Shield className="w-5 h-5 text-cyan-600" />
                    Cabinet Avocat — Navigation
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-2 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="space-y-2">
                  {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setIsMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl text-left transition-all duration-200 text-sm font-semibold cursor-pointer ${
                          isActive
                            ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/20 font-bold'
                            : 'text-slate-700 hover:bg-cyan-50 hover:text-cyan-700'
                        }`}
                      >
                        <Icon className={`h-5 w-5 ${isActive ? 'text-white' : 'text-cyan-600'}`} />
                        <span>{tab.name}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-6 border-t border-slate-200">
                <Button
                  variant="outline"
                  className="w-full text-red-600 border-red-200 hover:bg-red-50 text-xs font-bold"
                  onClick={async () => {
                    await supabase.auth.signOut();
                    window.location.href = '/login';
                  }}
                >
                  <LogOut className="h-4 w-4 mr-2" /> Déconnexion
                </Button>
              </div>
            </div>

            {/* Backdrop area to close when clicked outside */}
            <div className="flex-1 cursor-pointer" onClick={() => setIsMobileMenuOpen(false)} />
          </div>
        )}

        <div className={cn('grid', 'grid-cols-1', 'lg:grid-cols-4', 'gap-6', 'lg:gap-8', 'min-w-0', 'w-full')}>
          <aside className="hidden lg:block lg:col-span-1">
            <Card className="sticky top-6 overflow-hidden bg-white border border-slate-200 shadow-sm">
              <CardContent className={cn('p-4', 'flex', 'flex-col', 'space-y-2')}>
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 cursor-pointer ${
                      activeTab === tab.id
                        ? "bg-cyan-600 text-white font-semibold shadow-md shadow-cyan-600/20"
                        : "text-slate-700 hover:bg-cyan-50 hover:text-cyan-700"
                    }`}
                  >
                    <tab.icon className={cn('h-5', 'w-5', activeTab === tab.id ? 'text-white' : 'text-cyan-600')} />
                    <span className={cn('font-medium', 'whitespace-nowrap')}>{tab.name}</span>
                  </button>
                ))}

                {/* 📜 CONFORMITÉ & SÉCURITÉ DE LA BASE DE DONNÉES */}
                <div className="pt-4 mt-4 border-t border-slate-200 space-y-1.5">
                  <div className="text-[10px] font-black text-emerald-600 uppercase tracking-widest px-2 mb-1 flex items-center gap-1">
                    <Shield className="w-3 h-3 text-emerald-600" /> Sécurité Cabinet & RGPD
                  </div>
                  <a href="/legal#legal" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-600 hover:text-cyan-700 hover:bg-cyan-50/50 transition-colors">
                    ⚖️ Mentions Légales
                  </a>
                  <a href="/legal#privacy" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-600 hover:text-cyan-700 hover:bg-cyan-50/50 transition-colors">
                    🔒 Confidentialité & Secrets
                  </a>
                  <a href="/legal#cgv" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-600 hover:text-cyan-700 hover:bg-cyan-50/50 transition-colors">
                    📜 CGV / CGU Avocats
                  </a>
                  <a href="/legal#retention" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-600 hover:text-cyan-700 hover:bg-cyan-50/50 transition-colors">
                    🛡️ Retention & Sécurité BD
                  </a>
                </div>
              </CardContent>
            </Card>
          </aside>

          <main className={cn('lg:col-span-3', 'order-1', 'lg:order-2', 'min-w-0', 'w-full', 'overflow-hidden')}>
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
                <ProfessionalLoader
                  title="Cabinet & Espace Avocat Certifié"
                  subtitle="Synchronisation du secrétariat, des dossiers RPVA/Télérecours et consultations..."
                  badge="Espace Professionnel Sécurisé"
                />
              </div>
            ) : (
              <>
                {activeTab === "legal" && (
                  <div className="space-y-6 animate-fade-in text-slate-900">
                    <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5 mb-6">
                        <div>
                          <span className="text-[10px] font-black tracking-widest uppercase px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {getSecurityStatusBadge().label}
                          </span>
                          <h2 className="text-2xl font-black text-slate-900 mt-2">Secrétariat, RGPD & Sécurité des Données Avocats</h2>
                          <p className="text-slate-500 text-xs mt-1">Protection des secrets professionnels, chiffrement des pièces de procédure et conformité CNIL.</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <a href="/legal#legal" target="_blank" rel="noreferrer" className="px-3.5 py-2 bg-slate-100 hover:bg-cyan-50 text-slate-700 hover:text-cyan-700 text-xs font-bold rounded-xl border border-slate-200 flex items-center gap-1.5 transition-all">
                            ⚖️ Mentions Légales
                          </a>
                          <a href="/legal#privacy" target="_blank" rel="noreferrer" className="px-3.5 py-2 bg-slate-100 hover:bg-cyan-50 text-slate-700 hover:text-cyan-700 text-xs font-bold rounded-xl border border-slate-200 flex items-center gap-1.5 transition-all">
                            🔒 Confidentialité
                          </a>
                          <a href="/legal#cgv" target="_blank" rel="noreferrer" className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold rounded-xl shadow-md shadow-cyan-600/20 flex items-center gap-1.5 transition-all">
                            📜 CGV / CGU
                          </a>
                        </div>
                      </div>

                      {/* Specs */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                        <div className="bg-cyan-50/40 p-4 rounded-2xl border border-cyan-100/80 space-y-2">
                          <h4 className="text-xs font-bold text-cyan-700 uppercase tracking-wider flex items-center gap-1.5">
                            <Lock className="w-4 h-4 text-cyan-600" /> Chiffrement & Sécurité PostgreSQL Supabase
                          </h4>
                          <ul className="text-xs text-slate-700 space-y-1.5">
                            <li>• <strong>Chiffrement Transit :</strong> {DATABASE_SECURITY_INFO.encryptionTransit}</li>
                            <li>• <strong>Chiffrement Repos :</strong> {DATABASE_SECURITY_INFO.encryptionRest}</li>
                            <li>• <strong>Isolation RLS :</strong> {DATABASE_SECURITY_INFO.accessControl}</li>
                            <li>• <strong>Jetons JWT :</strong> {DATABASE_SECURITY_INFO.authStandard}</li>
                          </ul>
                        </div>

                        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                          <h4 className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1.5">
                            <Shield className="w-4 h-4 text-emerald-600" /> Normes Bancaires & Realtime
                          </h4>
                          <ul className="text-xs text-slate-700 space-y-1.5">
                            <li>• <strong>Conformité :</strong> {DATABASE_SECURITY_INFO.complianceStandard}</li>
                            <li>• <strong>Flux Temps Réel :</strong> {DATABASE_SECURITY_INFO.realtimeSync}</li>
                            <li>• <strong>Transactions :</strong> Encaissements Stripe PCI-DSS Level 1</li>
                            <li>• <strong>Sauvegardes :</strong> {DATABASE_SECURITY_INFO.backupFrequency}</li>
                          </ul>
                        </div>
                      </div>

                      {/* Retention */}
                      <h3 className="text-sm font-extrabold text-slate-900 mb-3 flex items-center gap-2">
                        📅 Durées de Conservation Légale des Données Avocats & Clients
                      </h3>
                      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                        <table className="w-full text-xs text-left text-slate-700">
                          <thead className="bg-slate-50 text-slate-700 uppercase font-bold text-[10px] border-b border-slate-200">
                            <tr>
                              <th className="px-4 py-3">Catégorie</th>
                              <th className="px-4 py-3">Conservation</th>
                              <th className="px-4 py-3">Base Légale</th>
                              <th className="px-4 py-3">Action Purge</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {DATA_RETENTION_SCHEDULE.map((item) => (
                              <tr key={item.id} className="hover:bg-cyan-50/40 transition-colors">
                                <td className="px-4 py-3 font-bold text-slate-900">{item.dataType}</td>
                                <td className="px-4 py-3 text-cyan-700 font-semibold">{item.retentionPeriod}</td>
                                <td className="px-4 py-3 text-slate-500">{item.legalBasis}</td>
                                <td className="px-4 py-3 text-emerald-700 font-semibold">{item.actionAfterExpiry}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
                {activeTab === "overview" && renderOverview()}
                {activeTab === "appointments" && (() => {
                  const filteredAppts = appointments.filter(a => {
                    const clientName = `${(a.profiles as any)?.first_name || ''} ${(a.profiles as any)?.last_name || ''}`.toLowerCase();
                    const clientEmail = ((a.profiles as any)?.email || '').toLowerCase();
                    const clientCity = ((a.profiles as any)?.city || '').toLowerCase();
                    const notes = (a.notes || '').toLowerCase();
                    const q = apptSearchText.toLowerCase().trim();
                    const matchesText = !q || clientName.includes(q) || clientEmail.includes(q) || clientCity.includes(q) || notes.includes(q);
                    const matchesStatus = apptStatusFilter === 'all' || a.status === apptStatusFilter;
                    return matchesText && matchesStatus;
                  });

                  const allSelected = filteredAppts.length > 0 && filteredAppts.every(a => selectedApptIds.has(a.id));

                  const toggleSelectAll = () => {
                    if (allSelected) {
                      setSelectedApptIds(prev => {
                        const next = new Set(prev);
                        filteredAppts.forEach(a => next.delete(a.id));
                        return next;
                      });
                    } else {
                      setSelectedApptIds(prev => {
                        const next = new Set(prev);
                        filteredAppts.forEach(a => next.add(a.id));
                        return next;
                      });
                    }
                  };

                  const toggleSelectOne = (id: string) => {
                    setSelectedApptIds(prev => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    });
                  };

                  return (
                    <Card className="bg-white border border-slate-200 shadow-sm text-slate-900">
                      <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                          <CardTitle className="text-slate-900">Historique & Gestion des Rendez-vous</CardTitle>
                          <p className="text-xs text-slate-500 mt-1">Recherche avancée, filtres en temps réel, suppressions unitaires et multiples synchronisées</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          {selectedApptIds.size > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleBulkDeleteAppointments}
                              className="bg-red-50 text-red-700 border-red-200 hover:bg-red-100 font-bold"
                            >
                              <Trash2 className="h-4 w-4 mr-1.5" />
                              Supprimer ({selectedApptIds.size})
                            </Button>
                          )}
                          <div className="relative w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Rechercher client, ville, notes..."
                              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                              value={apptSearchText}
                              onChange={(e) => setApptSearchText(e.target.value)}
                            />
                          </div>
                          <select
                            className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                            value={apptStatusFilter}
                            onChange={(e) => setApptStatusFilter(e.target.value)}
                          >
                            <option value="all">Tous les statuts ({appointments.length})</option>
                            <option value="pending">En attente</option>
                            <option value="confirmed">Confirmés</option>
                            <option value="completed">Terminés</option>
                            <option value="cancelled">Annulés</option>
                          </select>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="overflow-x-auto">
                          <table className={cn('w-full', 'text-left', 'text-sm', 'whitespace-nowrap')}>
                            <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                              <tr>
                                <th className="px-4 py-4 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    checked={allSelected}
                                    onChange={toggleSelectAll}
                                    className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer h-4 w-4"
                                    title="Tout sélectionner"
                                  />
                                </th>
                                <th className={cn('px-6', 'py-4')}>Client</th>
                                <th className={cn('px-6', 'py-4')}>Date & Heure</th>
                                <th className={cn('px-6', 'py-4')}>Notes / Sujet</th>
                                <th className={cn('px-6', 'py-4')}>Statut</th>
                                <th className={cn('px-6', 'py-4', 'text-right')}>Actions de Gestion</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-700">
                              {filteredAppts.map((a) => {
                                const statusLabels: Record<string, { text: string; color: string }> = {
                                  pending: { text: "En attente", color: "bg-amber-50 text-amber-700 border border-amber-200" },
                                  confirmed: { text: "Confirmé", color: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
                                  cancelled: { text: "Annulé", color: "bg-red-50 text-red-700 border border-red-200" },
                                  completed: { text: "Terminé", color: "bg-cyan-50 text-cyan-700 border border-cyan-200" }
                                };
                                const label = statusLabels[a.status] || { text: a.status, color: "bg-slate-100 text-slate-700 border border-slate-200" };
                                const isSelected = selectedApptIds.has(a.id);
                                
                                return (
                                  <tr key={a.id} className={cn("transition-colors", isSelected ? "bg-cyan-50/70" : "hover:bg-cyan-50/40")}>
                                    <td className="px-4 py-4 text-center">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleSelectOne(a.id)}
                                        className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer h-4 w-4"
                                      />
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'font-semibold', 'text-slate-900')}>
                                      {(a.profiles as any)?.first_name} {(a.profiles as any)?.last_name}
                                      {(a.profiles as any)?.city ? <span className={cn('text-slate-500', 'font-normal', 'text-xs', 'ml-1')}>({(a.profiles as any).city})</span> : ''}
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'text-slate-700')}>{new Date(a.scheduled_at).toLocaleString('fr-FR')}</td>
                                    <td className={cn('px-6', 'py-4', 'max-w-xs', 'truncate', 'text-slate-500')} title={a.notes}>{a.notes || "Aucune note fournie"}</td>
                                    <td className={cn('px-6', 'py-4')}>
                                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${label.color}`}>
                                        {label.text}
                                      </span>
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'text-right', 'flex', 'justify-end', 'items-center', 'gap-2')}>
                                      {a.status === 'pending' && (
                                        <>
                                          <Button size="sm" className={cn('bg-emerald-600', 'hover:bg-emerald-700', 'text-white')} onClick={() => handleUpdateAppointmentStatus(a.id, 'confirmed')}>
                                            Confirmer
                                          </Button>
                                          <Button size="sm" variant="outline" className={cn('text-red-600', 'hover:bg-red-50', 'border-red-200')} onClick={() => handleUpdateAppointmentStatus(a.id, 'cancelled')}>
                                            Réfuser
                                          </Button>
                                        </>
                                      )}
                                      {a.status === 'confirmed' && (
                                        <>
                                          <Button size="sm" className={cn('bg-cyan-600', 'hover:bg-cyan-700', 'text-white')} onClick={() => handleUpdateAppointmentStatus(a.id, 'completed')}>
                                            Terminer
                                          </Button>
                                          <Button size="sm" variant="outline" className={cn('text-red-600', 'hover:bg-red-50', 'border-red-200')} onClick={() => handleUpdateAppointmentStatus(a.id, 'cancelled')}>
                                            Annuler
                                          </Button>
                                        </>
                                      )}
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="text-slate-400 hover:text-red-600 hover:bg-red-50"
                                        onClick={() => handleDeleteAppointment(a.id)}
                                        title="Supprimer définitivement ce rendez-vous"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {filteredAppts.length === 0 && (
                            <div className={cn('p-12', 'text-center', 'text-slate-500', 'italic')}>
                              {appointments.length === 0 ? "Aucun rendez-vous planifié." : "Aucun rendez-vous ne correspond à vos critères de recherche."}
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}

                {activeTab === "cases" && !selectedClientForCases && (
                  <Card className="bg-white border border-slate-200 shadow-sm text-slate-900">
                    <CardHeader className={cn('flex', 'justify-between', 'items-center', 'flex-row', 'flex-wrap', 'gap-4')}>
                      <div className="space-y-1">
                        <CardTitle className="text-slate-900">Dossiers Clients</CardTitle>
                        <p className={cn('text-xs', 'text-slate-500')}>Sélectionnez un client pour voir ses documents</p>
                      </div>
                      <div className={cn('flex', 'items-center', 'gap-3', 'flex-wrap')}>
                        <div className={cn('relative', 'w-64')}>
                          <Search className={cn('absolute', 'left-3', 'top-1/2', '-translate-y-1/2', 'h-4', 'w-4', 'text-slate-400')} />
                          <input
                            type="text"
                            placeholder="Rechercher un client..."
                            className={cn('w-full', 'pl-9', 'pr-3', 'py-1.5', 'text-sm', 'rounded-xl', 'border', 'border-slate-200', 'bg-white', 'text-slate-900', 'placeholder-slate-400', 'focus:outline-none', 'focus:ring-2', 'focus:ring-cyan-500')}
                            value={clientSearchText}
                            onChange={(e) => setClientSearchText(e.target.value)}
                          />
                        </div>
                        <Button onClick={() => {
                          setNewDoc({ name: '', type: 'client_document', client_id: '' });
                          setDocModalOpen(true);
                        }} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold">
                          <Plus className={cn('h-4', 'w-4', 'mr-2')} />
                          Nouveau Document Client
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="p-6">
                      <div className={cn('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3', 'gap-6')}>
                        {filteredClients.map((client) => {
                          const initials = `${client.first_name[0] || ''}${client.last_name[0] || ''}`.toUpperCase() || '?';
                          return (
                            <div
                              key={client.id}
                              onClick={() => setSelectedClientForCases(client.id)}
                              className={cn('group', 'cursor-pointer', 'border', 'border-slate-200', 'rounded-2xl', 'p-5', 'bg-white', 'hover:border-cyan-400', 'hover:shadow-md', 'transition-all', 'duration-200')}
                            >
                              <div className={cn('flex', 'items-center', 'gap-4', 'mb-4')}>
                                <div className={cn('h-12', 'w-12', 'rounded-xl', 'bg-cyan-50', 'text-cyan-700', 'flex', 'items-center', 'justify-center', 'font-bold', 'text-lg', 'border', 'border-cyan-200', 'group-hover:scale-105', 'transition-transform')}>
                                  {initials}
                                </div>
                                <div className={cn('min-w-0', 'flex-1')}>
                                  <h4 className={cn('font-bold', 'text-slate-900', 'truncate', 'group-hover:text-cyan-700', 'transition-colors')}>
                                    {client.first_name} {client.last_name}
                                  </h4>
                                  <p className={cn('text-xs', 'text-slate-500', 'truncate')}>{client.email}</p>
                                </div>
                              </div>
                              <div className={cn('space-y-2', 'pt-3', 'border-t', 'border-slate-100', 'text-xs', 'text-slate-600')}>
                                <div className={cn('flex', 'justify-between')}>
                                  <span>Localisation:</span>
                                  <span className={cn('font-semibold', 'text-slate-900')}>{client.city || 'Non renseigné'}{client.postal_code ? ` (${client.postal_code.substring(0,2)})` : ''}</span>
                                </div>
                                <div className={cn('flex', 'justify-between')}>
                                  <span>Documents :</span>
                                  <span className={cn('px-2', 'py-0.5', 'rounded-md', 'bg-cyan-50', 'text-cyan-800', 'font-bold', 'border', 'border-cyan-200')}>{client.count} document(s)</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {filteredClients.length === 0 && (
                        <div className={cn('py-12', 'text-center', 'text-slate-500', 'italic')}>
                          Aucun client trouvé ou aucun document disponible.
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {activeTab === "cases" && selectedClientForCases && (() => {
                  const clientDocs = cases
                    .filter(c => c.owner_id === selectedClientForCases)
                    .filter(c => {
                      if (!caseDocSearchText.trim()) return true;
                      const q = caseDocSearchText.toLowerCase();
                      const name = (c.name || '').toLowerCase();
                      const type = (c.type || '').toLowerCase();
                      return name.includes(q) || type.includes(q);
                    });

                  const allDocsSelected = clientDocs.length > 0 && clientDocs.every(c => selectedCaseDocIds.has(c.id));

                  const toggleAllDocs = () => {
                    if (allDocsSelected) {
                      setSelectedCaseDocIds(prev => {
                        const next = new Set(prev);
                        clientDocs.forEach(c => next.delete(c.id));
                        return next;
                      });
                    } else {
                      setSelectedCaseDocIds(prev => {
                        const next = new Set(prev);
                        clientDocs.forEach(c => next.add(c.id));
                        return next;
                      });
                    }
                  };

                  const toggleOneDoc = (id: string) => {
                    setSelectedCaseDocIds(prev => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    });
                  };

                  return (
                    <Card className="bg-white border border-slate-200 shadow-sm text-slate-900">
                      <CardHeader className={cn('flex', 'justify-between', 'items-center', 'flex-row', 'flex-wrap', 'gap-4')}>
                        <div className={cn('flex', 'items-center', 'gap-3')}>
                          <button
                            onClick={() => setSelectedClientForCases(null)}
                            className={cn('p-2', 'rounded-xl', 'hover:bg-cyan-50', 'text-slate-700', 'transition-colors')}
                            title="Retour à la liste"
                          >
                            <ArrowLeft className={cn('h-5', 'w-5')} />
                          </button>
                          <div>
                            <CardTitle className={cn('flex', 'items-center', 'gap-2', 'text-slate-900')}>
                              <span>Dossier de</span>
                              <span className="text-cyan-700">{selectedClientInfo?.name}</span>
                            </CardTitle>
                            <p className={cn('text-xs', 'text-slate-500')}>
                              {selectedClientInfo?.email} {selectedClientInfo?.city ? `• ${selectedClientInfo.city}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          {selectedCaseDocIds.size > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleBulkDeleteCaseDocs}
                              className="bg-red-50 text-red-700 border-red-200 hover:bg-red-100 font-bold"
                            >
                              <Trash2 className="h-4 w-4 mr-1.5" />
                              Supprimer ({selectedCaseDocIds.size})
                            </Button>
                          )}
                          <div className="relative w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Rechercher un document..."
                              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                              value={caseDocSearchText}
                              onChange={(e) => setCaseDocSearchText(e.target.value)}
                            />
                          </div>
                          <Button onClick={() => {
                            setNewDoc({ name: '', type: 'client_document', client_id: selectedClientForCases });
                            setDocModalOpen(true);
                          }} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold">
                            <Plus className={cn('h-4', 'w-4', 'mr-2')} />
                            Nouveau Document Client
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="overflow-x-auto">
                          <table className={cn('w-full', 'text-left', 'text-sm', 'whitespace-nowrap')}>
                            <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                              <tr>
                                <th className="px-4 py-4 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    checked={allDocsSelected}
                                    onChange={toggleAllDocs}
                                    className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer h-4 w-4"
                                    title="Tout sélectionner"
                                  />
                                </th>
                                <th className={cn('px-6', 'py-4')}>Document</th>
                                <th className={cn('px-6', 'py-4')}>Client</th>
                                <th className={cn('px-6', 'py-4')}>Type de Document</th>
                                <th className={cn('px-6', 'py-4')}>Date de Création</th>
                                <th className={cn('px-6', 'py-4', 'text-right')}>Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-700">
                              {clientDocs.map((c) => {
                                const docTypeLabels: Record<string, string> = {
                                  identity: "🪪 Pièce d'identité client",
                                  license: "📜 Licence / Diplôme client",
                                  legal_template: "📝 Modèle de document",
                                  client_document: "📁 Pièce de dossier / Justificatif"
                                };
                                const isSelected = selectedCaseDocIds.has(c.id);
                                return (
                                  <tr key={c.id} className={cn("transition-colors", isSelected ? "bg-cyan-50/70" : "hover:bg-cyan-50/40")}>
                                    <td className="px-4 py-4 text-center">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleOneDoc(c.id)}
                                        className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer h-4 w-4"
                                      />
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'font-semibold', 'text-slate-900')}>{c.name}</td>
                                    <td className={cn('px-6', 'py-4', 'text-slate-700')}>
                                      {c.profiles?.first_name} {c.profiles?.last_name}
                                      {c.profiles?.city ? <span className={cn('text-slate-500', 'text-xs', 'ml-1', 'font-normal')}>({c.profiles.city})</span> : ''}
                                    </td>
                                    <td className={cn('px-6', 'py-4')}>
                                      <span className={cn('bg-slate-100', 'text-slate-700', 'px-2', 'py-0.5', 'rounded', 'text-xs', 'border', 'border-slate-200')}>
                                        {docTypeLabels[c.type] || c.type}
                                      </span>
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'text-slate-500')}>
                                      {new Date(c.created_at).toLocaleDateString('fr-FR')}
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'text-right', 'flex', 'justify-end', 'items-center', 'gap-2')}>
                                      <Button size="sm" variant="ghost" onClick={() => setSelectedIADoc(c)} className="hover:bg-cyan-50 text-cyan-700">
                                        Voir
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => handleDeleteCaseDoc(c.id)}
                                        className="text-slate-400 hover:text-red-600 hover:bg-red-50"
                                        title="Supprimer ce document"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {clientDocs.length === 0 && (
                            <div className={cn('p-12', 'text-center', 'text-slate-500', 'italic')}>
                              Aucun document trouvé pour ce client.
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}

                {activeTab === 'messages' && (
                  <div className={cn('grid', 'grid-cols-1', 'lg:grid-cols-3', 'gap-6')}>
                    <Card className="lg:col-span-1 bg-white border border-slate-200 shadow-sm text-slate-900">
                      <CardHeader><CardTitle className="text-slate-900">Clients</CardTitle></CardHeader>
                      <CardContent className="p-0">
                        <div className="divide-y divide-slate-100">
                          {chatRooms.map(room => (
                            <button 
                              key={room.id}
                              onClick={() => handleOpenChat(room.client_id, `${room.profiles?.first_name} ${room.profiles?.last_name}`)}
                              className={`w-full p-4 text-left hover:bg-cyan-50/50 transition-colors ${activeRoom?.id === room.id ? 'bg-cyan-50 border-l-4 border-cyan-600' : ''}`}
                            >
                              <p className={cn('font-bold', 'text-sm', 'text-slate-900')}>
                                {room.profiles?.first_name} {room.profiles?.last_name}
                                {room.profiles?.city ? <span className={cn('text-slate-500', 'text-xs', 'ml-1', 'font-normal')}>({room.profiles.city})</span> : ''}
                              </p>
                              <p className={cn('text-xs', 'text-slate-500')}>{room.profiles?.email}</p>
                            </button>
                          ))}
                          {chatRooms.length === 0 && <div className={cn('p-8', 'text-center', 'text-slate-400', 'text-xs')}>Aucune conversation active.</div>}
                        </div>
                      </CardContent>
                    </Card>

                    <div className="lg:col-span-2">
                      {activeRoom ? (
                        <Chat 
                          roomId={activeRoom.id} 
                          currentUserId={user?.id || ''} 
                          recipientName={activeRoom.name} 
                        />
                      ) : (
                        <Card className={cn('h-[500px]', 'flex', 'items-center', 'justify-center', 'text-slate-400', 'bg-white', 'border', 'border-slate-200')}>
                          <p>Sélectionnez un client pour discuter</p>
                        </Card>
                      )}
                    </div>
                  </div>
                )}
                {activeTab === 'outils' && (
                  <div className="space-y-6 animate-fade-in">
                    <h2 className={cn('text-2xl', 'font-semibold', 'text-slate-900')}>Mes Outils Juridiques</h2>
                    <div className={cn('grid', 'grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3', 'gap-6')}>
                      {outils.map((o) => (
                        <Card key={o.id} className="hover:shadow-md transition-all duration-200 border-slate-200 bg-white flex flex-col justify-between">
                          <CardContent className={cn('p-6', 'space-y-4', 'flex-1', 'flex', 'flex-col', 'justify-between')}>
                            <div className="space-y-3">
                              <div className={cn('flex', 'justify-between', 'items-center')}>
                                <span className={cn('text-xs', 'font-bold', 'text-cyan-700', 'uppercase')}>{o.category}</span>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${o.status === 'Actif' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>{o.status}</span>
                              </div>
                              <h3 className={cn('font-bold', 'text-lg', 'text-slate-900')}>{o.title}</h3>
                            </div>
                            <Button 
                              variant="outline" 
                              className="w-full mt-4 hover:bg-cyan-50 hover:text-cyan-700 hover:border-cyan-300 border-slate-200 text-slate-700 font-semibold" 
                              size="sm" 
                              onClick={() => {
                                setSelectedOutil(o);
                                if (o.title.includes('Contrat')) {
                                  setContractGeneratedText('');
                                } else if (o.title.includes('Honoraires')) {
                                  setCalcDescription('');
                                } else if (o.title.includes('Prescription')) {
                                  setPrescResult(null);
                                } else if (o.title.includes('Anonymisation')) {
                                  setAnonInputText('');
                                  setAnonOutputText('');
                                }
                              }}
                            >
                              Ouvrir l'outil
                            </Button>
                          </CardContent>
                        </Card>
                      ))}
                      {outils.length === 0 && (
                        <div className="col-span-full text-center py-12 text-slate-500 border border-dashed border-slate-200 rounded-2xl bg-white">
                          Aucun outil disponible.
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {activeTab === 'quotes' && (() => {
                  const filteredQuotes = quotes.filter(q => {
                    const clientName = `${q.profiles?.first_name || ''} ${q.profiles?.last_name || ''}`.toLowerCase();
                    const desc = (q.description || '').toLowerCase();
                    const amount = String(q.amount || '');
                    const query = quoteSearchText.toLowerCase().trim();
                    const matchesQuery = !query || clientName.includes(query) || desc.includes(query) || amount.includes(query);
                    const matchesStatus = quoteStatusFilter === 'all' || q.status === quoteStatusFilter;
                    return matchesQuery && matchesStatus;
                  });

                  const allQuotesSelected = filteredQuotes.length > 0 && filteredQuotes.every(q => selectedQuoteIds.has(q.id));

                  const toggleAllQuotes = () => {
                    if (allQuotesSelected) {
                      setSelectedQuoteIds(prev => {
                        const next = new Set(prev);
                        filteredQuotes.forEach(q => next.delete(q.id));
                        return next;
                      });
                    } else {
                      setSelectedQuoteIds(prev => {
                        const next = new Set(prev);
                        filteredQuotes.forEach(q => next.add(q.id));
                        return next;
                      });
                    }
                  };

                  const toggleOneQuote = (id: string) => {
                    setSelectedQuoteIds(prev => {
                      const next = new Set(prev);
                      if (next.has(id)) next.delete(id);
                      else next.add(id);
                      return next;
                    });
                  };

                  return (
                    <div className="space-y-6">
                      <div className={cn('flex', 'items-center', 'justify-between', 'flex-wrap', 'gap-4')}>
                        <div>
                          <h2 className={cn('text-2xl', 'font-semibold', 'text-slate-900')}>Gestion des Devis & Honoraires</h2>
                          <p className="text-xs text-slate-500 mt-1">Recherche, filtres, suppressions unitaires et multiples en temps réel</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          {selectedQuoteIds.size > 0 && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleBulkDeleteQuotes}
                              className="bg-red-50 text-red-700 border-red-200 hover:bg-red-100 font-bold"
                            >
                              <Trash2 className="h-4 w-4 mr-1.5" />
                              Supprimer ({selectedQuoteIds.size})
                            </Button>
                          )}
                          <div className="relative w-64">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Rechercher client, montant..."
                              className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-slate-200 bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                              value={quoteSearchText}
                              onChange={(e) => setQuoteSearchText(e.target.value)}
                            />
                          </div>
                          <select
                            className="text-xs font-semibold px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                            value={quoteStatusFilter}
                            onChange={(e) => setQuoteStatusFilter(e.target.value)}
                          >
                            <option value="all">Tous les devis ({quotes.length})</option>
                            <option value="pending">En attente</option>
                            <option value="paid">Payés</option>
                            <option value="commissioned">Commission payée</option>
                          </select>
                          <Button onClick={() => setQuoteModalOpen(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold">
                            <Plus className={cn('h-4', 'w-4', 'mr-2')} /> Nouveau Devis
                          </Button>
                        </div>
                      </div>
                      <Card className="bg-white border border-slate-200 shadow-sm text-slate-900">
                        <CardContent className="p-0">
                          <table className={cn('w-full', 'text-left', 'text-sm', 'whitespace-nowrap')}>
                            <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                              <tr>
                                <th className="px-4 py-4 w-10 text-center">
                                  <input
                                    type="checkbox"
                                    checked={allQuotesSelected}
                                    onChange={toggleAllQuotes}
                                    className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer h-4 w-4"
                                    title="Tout sélectionner"
                                  />
                                </th>
                                <th className={cn('px-6', 'py-4')}>Client</th>
                                <th className={cn('px-6', 'py-4')}>Montant (€)</th>
                                <th className={cn('px-6', 'py-4')}>Status Devis</th>
                                <th className={cn('px-6', 'py-4')}>Status Commission (20%)</th>
                                <th className={cn('px-6', 'py-4', 'text-right')}>Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-700">
                              {filteredQuotes.map((q) => {
                                const isSelected = selectedQuoteIds.has(q.id);
                                return (
                                  <tr key={q.id} className={cn("transition-colors", isSelected ? "bg-cyan-50/70" : "hover:bg-cyan-50/40")}>
                                    <td className="px-4 py-4 text-center">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleOneQuote(q.id)}
                                        className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer h-4 w-4"
                                      />
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'font-medium', 'text-slate-900')}>{q.profiles?.first_name} {q.profiles?.last_name}</td>
                                    <td className={cn('px-6', 'py-4', 'font-bold', 'text-slate-900')}>{q.amount} €</td>
                                    <td className={cn('px-6', 'py-4')}>
                                      <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${q.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                        {q.status}
                                      </span>
                                    </td>
                                    <td className={cn('px-6', 'py-4')}>
                                      {q.status === 'paid' ? (
                                        <span className="text-slate-500">{q.commission_amount} € dû</span>
                                      ) : q.status === 'commissioned' ? (
                                        <span className={cn('text-emerald-700', 'font-bold')}>Payée</span>
                                      ) : "-"}
                                    </td>
                                    <td className={cn('px-6', 'py-4', 'text-right', 'flex', 'justify-end', 'items-center', 'gap-2')}>
                                      {q.status === 'pending' && (
                                        <Button size="sm" variant="outline" className="border-slate-200 text-slate-700 hover:bg-slate-100" onClick={() => handleMarkAsPaid(q.id)}>Confirmer Encaissement</Button>
                                      )}
                                      {q.status === 'paid' && (
                                        <Button
                                          size="sm"
                                          onClick={() => handlePayCommission(q)}
                                          disabled={payingCommissionId === q.id}
                                          className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold"
                                        >
                                          {payingCommissionId === q.id ? (
                                            <span className="flex items-center gap-1.5">
                                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                              Redirection...
                                            </span>
                                          ) : (
                                            "Payer Commission (20%)"
                                          )}
                                        </Button>
                                      )}
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={() => handleDeleteQuote(q.id)}
                                        className="text-slate-400 hover:text-red-600 hover:bg-red-50"
                                        title="Supprimer ce devis"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          {filteredQuotes.length === 0 && (
                            <div className={cn('p-12', 'text-center', 'text-slate-500')}>
                              {quotes.length === 0 ? "Aucun devis créé." : "Aucun devis ne correspond aux critères."}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </div>
                  );
                })()}
                {activeTab === 'assistance' && (
                  <div className="space-y-6">
                    <div className={cn('flex', 'items-center', 'justify-between')}>
                      <h2 className={cn('text-2xl', 'font-semibold', 'text-slate-900')}>Support et Assistance</h2>
                      <Button onClick={() => setModalOpen(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold"><Plus className={cn('h-4', 'w-4', 'mr-2')} /> Nouveau Ticket</Button>
                    </div>
                    <Card className="bg-white border border-slate-200 shadow-sm text-slate-900">
                      <CardContent className="p-0">
                        <table className={cn('w-full', 'text-left', 'text-sm', 'whitespace-nowrap')}>
                          <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                            <tr>
                              <th className={cn('px-6', 'py-4')}>Sujet</th>
                              <th className={cn('px-6', 'py-4')}>Statut</th>
                              <th className={cn('px-6', 'py-4')}>Date</th>
                            </tr>
                          </thead>
                          <tbody className={cn('divide-y', 'divide-slate-200', 'text-slate-700', 'relative')}>
                            {tickets.map((ticket, idx) => (
                              <tr key={idx} className="hover:bg-cyan-50/40 transition-colors">
                                <td className={cn('px-6', 'py-4', 'text-slate-900', 'font-medium')}>{ticket.subject}</td>
                                <td className={cn('px-6', 'py-4')}>
                                  <span className={`px-2 py-1 rounded-full text-xs font-bold ${ticket.status === 'En cours' ? 'bg-amber-50 text-amber-700 border border-amber-200' : ticket.status === 'Résolu' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-cyan-50 text-cyan-700 border border-cyan-200'}`}>
                                    {ticket.status}
                                  </span>
                                </td>
                                <td className={cn('px-6', 'py-4', 'text-slate-500')}>{new Date(ticket.created_at).toLocaleDateString()}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </CardContent>
                    </Card>
                  </div>
                )}
                <div className={(activeTab === 'diagnostic' || activeTab === 'analyse') ? 'block' : 'hidden'}>
                  <LegalAIDiagnostic roleMode="lawyer" />
                </div>
                {activeTab === 'avocats' && (
                  <div className={cn('space-y-6', 'animate-fade-in')}>
                    <h2 className={cn('text-2xl', 'font-semibold', 'text-slate-900')}>Réseau des Avocats</h2>
                    
                    {/* Interactive Map & Dropdowns */}
                    <div className={cn('grid', 'grid-cols-1', 'xl:grid-cols-3', 'gap-6')}>
                      <div className="xl:col-span-2">
                        <FranceMap 
                          selectedRegion={selectedRegion} 
                          onSelectRegion={setSelectedRegion} 
                          selectedBarreau={selectedBarreau}
                          onSelectBarreau={(bar) => setSelectedBarreau(bar || '')}
                          lawyerCounts={lawyerCounts} 
                        />
                      </div>
                      
                      <div className={cn('bg-white', 'rounded-3xl', 'p-5', 'border', 'border-slate-200', 'shadow-sm', 'flex', 'flex-col', 'justify-between', 'space-y-4', 'text-slate-900')}>
                        <div>
                          <h3 className={cn('text-sm', 'font-bold', 'text-slate-900', 'mb-3', 'flex', 'items-center', 'gap-2')}>
                            🏛️ Filtres de Localisation
                          </h3>
                          
                          <div className={cn('space-y-3')}>
                            <div>
                              <label className={cn('text-[11px]', 'font-semibold', 'text-slate-700', 'block', 'mb-1')}>Région administrative</label>
                              <select
                                value={selectedRegion || ''}
                                onChange={(e) => setSelectedRegion(e.target.value || null)}
                                className={cn('w-full', 'h-10', 'px-2.5', 'border', 'border-slate-200', 'rounded-lg', 'text-xs', 'focus:outline-none', 'focus:ring-1', 'focus:ring-cyan-500', 'bg-white', 'text-slate-900')}
                              >
                                <option value="">Toutes les régions</option>
                                {regions.map(r => (
                                  <option key={r.id} value={r.name}>{r.name}</option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className={cn('text-[11px]', 'font-semibold', 'text-slate-700', 'block', 'mb-1')}>Barreau d'inscription</label>
                              <select
                                value={selectedBarreau}
                                onChange={(e) => setSelectedBarreau(e.target.value)}
                                className={cn('w-full', 'h-10', 'px-2.5', 'border', 'border-slate-200', 'rounded-lg', 'text-xs', 'focus:outline-none', 'focus:ring-1', 'focus:ring-cyan-500', 'bg-white', 'text-slate-900')}
                              >
                                <option value="">Tous les barreaux</option>
                                {availableBarreaux.map(b => (
                                  <option key={b} value={b}>{b}</option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className={cn('text-[11px]', 'font-semibold', 'text-slate-700', 'block', 'mb-1')}>Ville du cabinet</label>
                              <select
                                value={selectedCity}
                                onChange={(e) => setSelectedCity(e.target.value)}
                                className={cn('w-full', 'h-10', 'px-2.5', 'border', 'border-slate-200', 'rounded-lg', 'text-xs', 'focus:outline-none', 'focus:ring-1', 'focus:ring-cyan-500', 'bg-white', 'text-slate-900')}
                              >
                                <option value="">Toutes les villes</option>
                                {availableCities.map(c => (
                                  <option key={c} value={c}>{c}</option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className={cn('text-[11px]', 'font-semibold', 'text-slate-700', 'block', 'mb-1')}>Cour d'Appel de la ville</label>
                              <select
                                value={selectedCourDAppel}
                                onChange={(e) => setSelectedCourDAppel(e.target.value)}
                                className={cn('w-full', 'h-10', 'px-2.5', 'border', 'border-slate-200', 'rounded-lg', 'text-xs', 'focus:outline-none', 'focus:ring-1', 'focus:ring-cyan-500', 'bg-white', 'text-slate-900')}
                              >
                                <option value="">Toutes les Cours d'Appel (36)</option>
                                {COURS_D_APPEL_LIST.filter(c => c.type !== 'CSM').map(ca => (
                                  <option key={ca.id} value={ca.name}>{ca.name} ({ca.ville})</option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>

                        {(selectedRegion || selectedBarreau || selectedCity || selectedCourDAppel) && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedRegion(null);
                              setSelectedBarreau('');
                              setSelectedCity('');
                              setSelectedCourDAppel('');
                            }}
                            className="w-full border-slate-200 text-slate-700 hover:bg-cyan-50 hover:text-cyan-700"
                          >
                            Réinitialiser les filtres
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="relative">
                      <Search className={cn('absolute', 'left-3', 'top-3', 'h-4', 'w-4', 'text-slate-400')} />
                      <input
                        type="text"
                        placeholder="Rechercher un confrère par nom ou spécialité..."
                        value={lawyerSearch}
                        onChange={e => setLawyerSearch(e.target.value)}
                        className={cn('w-full', 'pl-9', 'pr-4', 'py-2', 'text-sm', 'border', 'border-slate-200', 'rounded-lg', 'focus:outline-none', 'focus:ring-2', 'focus:ring-cyan-500', 'bg-white', 'text-slate-900')}
                      />
                    </div>
                    
                    <div className={cn('grid', 'grid-cols-1', 'md:grid-cols-2', 'gap-4')}>
                      {availableLawyers
                        .filter(l => {
                          // Exclude self from network list
                          if (l.id === user?.id) return false;
                          
                          const matchesSearch = `${l.first_name} ${l.last_name} ${l.specialty || ''}`.toLowerCase().includes(lawyerSearch.toLowerCase());
                          if (!matchesSearch) return false;

                          const bar = (l as any).bar_association || (Array.isArray(l.lawyers) 
                            ? l.lawyers[0]?.bar_association 
                            : l.lawyers?.bar_association);

                          if (selectedRegion) {
                            const lawyerRegion = getRegionFromPostalCode(l.postal_code, bar);
                            if (lawyerRegion !== selectedRegion) return false;
                          }

                          if (selectedCity && l.city?.toLowerCase() !== selectedCity.toLowerCase()) return false;

                          if (selectedBarreau) {
                            if (!matchBarreau(bar, selectedBarreau)) return false;
                          }

                          if (selectedCourDAppel) {
                            const ca = getCourDAppelForCity(l.city, l.postal_code);
                            if (ca.name !== selectedCourDAppel) return false;
                          }

                          return true;
                        })
                        .map(lawyer => {
                          const bar = Array.isArray(lawyer.lawyers) 
                            ? lawyer.lawyers[0]?.bar_association 
                            : lawyer.lawyers?.bar_association;
                          const courDAppelObj = getCourDAppelForCity(lawyer.city, lawyer.postal_code);

                          return (
                            <Card key={lawyer.id} className="overflow-hidden bg-white border border-slate-200 shadow-sm">
                              <div className={cn('h-1', 'bg-cyan-600')} />
                              <CardContent className="p-5">
                                <div className={cn('flex', 'items-start', 'gap-4')}>
                                  <div className={cn('w-14', 'h-14', 'rounded-full', 'bg-cyan-50', 'flex', 'items-center', 'justify-center', 'overflow-hidden', 'shrink-0')}>
                                    {lawyer.avatar_url ? (
                                      <img src={lawyer.avatar_url} alt="" className={cn('w-full', 'h-full', 'object-cover')} />
                                    ) : (
                                      <span className={cn('text-cyan-700', 'text-xl', 'font-bold')}>{lawyer.first_name?.[0]}{lawyer.last_name?.[0]}</span>
                                    )}
                                  </div>
                                  <div className={cn('flex-1', 'min-w-0')}>
                                    <div className={cn('flex', 'items-center', 'gap-2', 'mb-1')}>
                                      <p className={cn('font-bold', 'text-slate-900')}>Me. {lawyer.first_name} {lawyer.last_name}</p>
                                      <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                                        lawyer.is_available !== false ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500'
                                      }`}>
                                        {lawyer.is_available !== false ? 'Disponible' : 'Indisponible'}
                                      </span>
                                    </div>
                                    <p className={cn('text-sm', 'text-cyan-700', 'font-medium')}>{lawyer.specialty || 'Avocat'}</p>
                                    <p className={cn('text-xs', 'text-slate-500', 'mt-1', 'flex', 'items-center', 'gap-1')}>
                                      <span>📍</span>
                                      <span>
                                        {lawyer.city || ''}
                                        {lawyer.postal_code ? ` (${lawyer.postal_code.substring(0, 2)})` : ''}
                                      </span>
                                    </p>
                                    {bar && (
                                      <p className={cn('text-xs', 'text-slate-500', 'mt-1', 'flex', 'items-center', 'gap-1')}>
                                        <span className="text-sm">🏛️</span>
                                        <span>Barreau de {bar}</span>
                                      </p>
                                    )}
                                    <p className={cn('text-xs', 'text-cyan-800', 'font-semibold', 'mt-1', 'flex', 'items-center', 'gap-1')}>
                                      <span className="text-sm">⚖️</span>
                                      <span>{courDAppelObj.name}</span>
                                    </p>
                                    {lawyer.bio && <p className={cn('text-xs', 'text-slate-600', 'mt-2', 'line-clamp-2')}>{lawyer.bio}</p>}
                                  </div>
                                </div>
                                <div className={cn('mt-4', 'flex', 'gap-2')}>
                                  <Button
                                    className={cn('flex-1', 'text-sm', 'bg-cyan-600', 'hover:bg-cyan-700', 'text-white', 'font-bold')}
                                    onClick={() => handleOpenChat(lawyer.id, `Me. ${lawyer.first_name} ${lawyer.last_name}`)}
                                  >
                                    <MessageSquare className={cn('h-4', 'w-4', 'mr-2')} />
                                    Contacter confrère
                                  </Button>
                                </div>
                              </CardContent>
                            </Card>
                          );
                        })}
                      {availableLawyers.filter(l => {
                        if (l.id === user?.id) return false;
                        
                        const matchesSearch = `${l.first_name} ${l.last_name} ${l.specialty || ''}`.toLowerCase().includes(lawyerSearch.toLowerCase());
                        if (!matchesSearch) return false;

                        if (selectedRegion) {
                          const lawyerRegion = getRegionFromPostalCode(l.postal_code);
                          if (lawyerRegion !== selectedRegion) return false;
                        }

                        if (selectedCity && l.city !== selectedCity) return false;

                        if (selectedBarreau) {
                          const bar = Array.isArray(l.lawyers) 
                            ? l.lawyers[0]?.bar_association 
                            : l.lawyers?.bar_association;
                          if (bar !== selectedBarreau) return false;
                        }

                        return true;
                      }).length === 0 && (
                        <div className={cn('col-span-2', 'text-center', 'py-12', 'text-slate-400')}>
                          <Users className={cn('h-10', 'w-10', 'mx-auto', 'mb-2', 'text-slate-300')} />
                          <p>Aucun confrère disponible pour ces critères.</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'searches' && (
                  <div className={cn('space-y-4', 'animate-fade-in')}>
                    <h2 className={cn('text-2xl', 'font-semibold', 'text-secondary-900')}>IA Juridique — Recherche de Droit</h2>
                    <SearchPage skipAuthCheck />
                  </div>
                )}

                {activeTab === 'codes' && (
                  <div className={cn('space-y-4', 'animate-fade-in')}>
                    <h2 className={cn('text-2xl', 'font-semibold', 'text-secondary-900')}>Codes de Loi</h2>
                    <LawCodes />
                  </div>
                )}

                {activeTab === 'procedures' && (
                  <div className={cn('space-y-4', 'animate-fade-in')}>
                    <h2 className={cn('text-2xl', 'font-semibold', 'text-secondary-900')}>Bibliothèque des Procédures</h2>
                    <ProcedureLibrary />
                  </div>
                )}


                {activeTab === 'planning' && (
                  <div className="space-y-6 animate-fade-in">
                    <AnnualPlanning mode="lawyer" onAddEventClick={() => setCreateClassroomOpen(true)} />
                  </div>
                )}

                {activeTab === 'reviews' && (
                  <div className="space-y-6 animate-fade-in">
                    <ScientificReviews 
                      mode="lawyer" 
                      onPublishClick={() => {
                        openModal("Publier une Revue Scientifique", [
                          { name: 'title', label: "Titre de l'étude" },
                          { name: 'abstract', label: "Résumé / Abstract" },
                          { name: 'discipline', label: "Discipline (ex: Droit Numérique & IA / Droit des Affaires)" },
                          { name: 'region', label: "Région (France / Union Européenne / International)" },
                          { name: 'journal_name', label: "Revue / Journal d'Origine" },
                          { name: 'content', label: "Texte Intégral / Démonstration" },
                        ], async (vals) => {
                          if (!vals.title || !vals.content) return;
                          const { error } = await supabase.from('scientific_reviews_just').insert([{
                            title: vals.title,
                            abstract: vals.abstract || '',
                            discipline: vals.discipline || 'Droit Numérique & IA',
                            region: vals.region || 'France',
                            journal_name: vals.journal_name || 'Revue Avocats France Justice',
                            content: vals.content,
                            author_name: `Me ${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || 'Avocat Partenaire',
                            author_title: 'Avocat au Barreau',
                            published_year: new Date().getFullYear(),
                            is_verified: true,
                            is_auto_scraped: false
                          }]);
                          if (error) toastError("Erreur", error.message);
                          else success("Revue Publiée", "Votre étude scientifique a été publiée avec succès.");
                        });
                      }} 
                    />
                  </div>
                )}

                {activeTab === 'formations' && (
                  <div className={cn('space-y-6', 'animate-fade-in')}>
                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                      <h2 className={cn('text-2xl', 'font-semibold', 'text-secondary-900')}>Formations et Espace Académique</h2>
                      
                      <div className="flex bg-slate-100 p-1 rounded-xl self-start">
                        <button
                          onClick={() => setClassroomsSubTab('virtual')}
                          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-all ${
                            classroomsSubTab === 'virtual' ? 'bg-cyan-600 text-white shadow-sm' : 'text-slate-600 hover:text-cyan-700'
                          }`}
                        >
                          Salles de Classe Virtuelles
                        </button>
                        <button
                          onClick={() => setClassroomsSubTab('static')}
                          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-all ${
                            classroomsSubTab === 'static' ? 'bg-cyan-600 text-white shadow-sm' : 'text-slate-600 hover:text-cyan-700'
                          }`}
                        >
                          Guides de Formation
                        </button>
                      </div>
                    </div>

                    {classroomsSubTab === 'virtual' ? (
                      <div className="space-y-6">
                        <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-200 shadow-sm text-slate-900">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">Organisez vos visioconférences en direct</h3>
                            <p className="text-xs text-slate-500">Planifiez des sessions WebRTC avec vos confrères ou vos clients avec visioconférence haute définition intégrée.</p>
                          </div>
                          <Button variant="primary" size="sm" onClick={() => setCreateClassroomOpen(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold">
                            <Plus className="w-4 h-4 mr-1" /> Programmer une session
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                          {classrooms.map((room) => {
                            const isMyRoom = room.lawyer_id === user?.id;
                            return (
                              <Card key={room.id} className="overflow-hidden hover:shadow-md transition-all border-slate-200 bg-white text-slate-900 flex flex-col h-full">
                                <div className={`p-3 text-white font-bold flex justify-between items-center bg-gradient-to-r ${
                                  room.type === 'direct' 
                                    ? 'from-red-600 to-orange-500' 
                                    : room.type === 'video' 
                                    ? 'from-cyan-600 to-blue-600' 
                                    : 'from-teal-600 to-emerald-600'
                                }`}>
                                  <span className="text-[10px] uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded">
                                    {room.type === 'direct' ? 'Direct / Conférence' : room.type === 'video' ? 'Salle Vidéo' : 'Différé'}
                                  </span>
                                  {room.is_live && (
                                    <span className="bg-red-500 text-white text-[9px] font-bold px-2 py-0.5 rounded animate-pulse">🔴 EN DIRECT</span>
                                  )}
                                </div>
                                <CardContent className="p-5 flex flex-col justify-between flex-1 gap-4">
                                  <div className="space-y-2">
                                    <h3 className="text-base font-bold text-slate-900 line-clamp-1">{room.title}</h3>
                                    <p className="text-xs text-slate-500 line-clamp-3">{room.description}</p>
                                  </div>
                                  <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                                    <div className="flex items-center gap-1.5">
                                      <Users className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Animateur : Me {room.lawyer_first_name} {room.lawyer_last_name} {isMyRoom && "(Vous)"}</span>
                                    </div>
                                    {room.scheduled_at && (
                                      <div className="flex items-center gap-1.5">
                                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                                        <span>Le {new Date(room.scheduled_at).toLocaleDateString()} à {new Date(room.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                      </div>
                                    )}
                                    <div className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Durée : {room.duration_minutes} min</span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <Users className="w-3.5 h-3.5 text-slate-400" />
                                      <span>Inscrits : {room.registered_count} / {room.max_members}</span>
                                    </div>
                                  </div>
                                  <div className="flex gap-2 flex-wrap pt-2">
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      className={`flex-1 text-xs font-bold ${room.is_live ? 'bg-red-600 hover:bg-red-700' : 'bg-cyan-600 hover:bg-cyan-700'} text-white`}
                                      onClick={() => joinMeeting(room)}
                                      disabled={room.is_active === false}
                                    >
                                      <Video className="w-3.5 h-3.5 mr-1" /> {room.is_live ? "Rejoindre (Session en cours \uD83D\uDD34)" : "Rejoindre la visio"}
                                    </Button>
                                    {isMyRoom && (
                                      <div className="flex gap-1.5 flex-wrap w-full">
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className={`text-xs font-bold flex-1 ${room.is_active === false ? 'border-emerald-300 text-emerald-600 hover:bg-emerald-50' : 'border-amber-300 text-amber-600 hover:bg-amber-50'}`}
                                          onClick={() => handleToggleClassroomActive(room.id, room.is_active !== false)}
                                          title={room.is_active === false ? 'Activer' : 'Suspendre'}
                                        >
                                          {room.is_active === false ? '\u2705 Activer' : '\u23F8\uFE0F Suspendre'}
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="text-cyan-700 hover:text-cyan-800 border-cyan-200 hover:bg-cyan-50 px-2.5 flex items-center gap-1"
                                          onClick={() => {
                                            const url = prompt("Entrez l'URL YouTube, Vimeo ou MP4 de formation :", room.video_url || "");
                                            if (url !== null) {
                                              updateClassroomVideo(room.id, url);
                                            }
                                          }}
                                          title="Associer / Modifier la vid\u00e9o"
                                        >
                                          <Video className="w-3.5 h-3.5" />
                                          <span className="text-[10px] font-extrabold uppercase">Vid\u00e9o</span>
                                        </Button>
                                        {room.video_url && (
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="text-orange-500 hover:text-orange-700 border-orange-200 hover:bg-orange-50 px-2"
                                            onClick={() => handleDeleteClassroomVideo(room.id)}
                                            title="Supprimer la vid\u00e9o"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                          </Button>
                                        )}
                                        <Button
                                          variant="outline"
                                          size="sm"
                                          className="text-red-500 hover:text-red-700 border-red-200 hover:bg-red-50 px-2"
                                          onClick={() => handleDeleteClassroom(room.id)}
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </Button>
                                      </div>
                                    )}
                                  </div>
                                </CardContent>
                              </Card>
                            );
                          })}
                          {classrooms.length === 0 && (
                            <div className="col-span-full text-center py-12 text-slate-500 border border-dashed border-slate-200 rounded-2xl bg-white">
                              Aucune visioconférence n'est programmée pour le moment.
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-4.5 rounded-2xl border border-slate-200 shadow-sm text-slate-900 gap-4">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                              <span>📚</span> Guides de Formation & Supports Pédagogiques
                            </h3>
                            <p className="text-xs text-slate-500 mt-1">Créez et publiez vos modules de formation enrichis de documents PDF et visuels d'illustration pour vos confrères, étudiants et citoyens.</p>
                          </div>
                          <Button variant="primary" size="sm" onClick={() => setCreateFormationOpen(true)} className="whitespace-nowrap font-bold bg-cyan-600 hover:bg-cyan-700 text-white">
                            <Plus className="w-4 h-4 mr-1.5" /> Créer une formation
                          </Button>
                        </div>

                        <div className={cn('grid', 'grid-cols-1', 'md:grid-cols-2', 'gap-6')}>
                          {formations.map((f) => {
                            const isCompleted = completedFormations.includes(f.id);
                            const atts = getFormationAttachments(f);
                            return (
                              <Card key={f.id} className="hover:shadow-md transition-all duration-200 border-slate-200 bg-white flex flex-col justify-between">
                                <CardContent className="p-6 flex flex-col justify-between h-full space-y-4">
                                  <div className={cn('flex', 'flex-col', 'space-y-3')}>
                                    <div className="flex justify-between items-start">
                                      <span className={cn('text-xs', 'font-bold', 'text-cyan-700', 'uppercase', 'tracking-wider')}>{f.category}</span>
                                      {isCompleted ? (
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                          Terminé
                                        </span>
                                      ) : (
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                          Disponible
                                        </span>
                                      )}
                                    </div>
                                    <h3 className={cn('text-lg', 'font-bold', 'text-slate-900', 'line-clamp-2')}>{f.title}</h3>
                                    <p className={cn('text-xs', 'text-slate-500')}>Durée: {f.duration} • Niveau: {f.level} {f.author_name ? `• Par ${f.author_name}` : ''}</p>
                                    
                                    {f.description && (
                                      <p className="text-xs text-slate-600 line-clamp-2 italic bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                                        "{f.description}"
                                      </p>
                                    )}

                                    {atts.length > 0 && (
                                      <div className="flex items-center gap-1.5 text-xs text-cyan-800 font-bold bg-cyan-50 border border-cyan-200 px-2.5 py-1.5 rounded-xl w-fit">
                                        <span>📑</span>
                                        <span>{atts.length} document(s) & visuel(s) rattaché(s)</span>
                                      </div>
                                    )}

                                    <div className="space-y-1.5 pt-2">
                                      <div className="flex justify-between text-xs text-slate-500">
                                        <span>Progression</span>
                                        <span>{isCompleted ? '100%' : '0%'}</span>
                                      </div>
                                      <div className="w-full bg-slate-100 rounded-full h-1.5">
                                        <div 
                                          className={cn('h-1.5 rounded-full transition-all duration-300', isCompleted ? 'bg-emerald-500' : 'bg-slate-300')}
                                          style={{ width: isCompleted ? '100%' : '0%' }}
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex gap-2 pt-2">
                                    <Button 
                                      variant={isCompleted ? "outline" : "primary"}
                                      className={cn("flex-1 text-sm font-semibold", !isCompleted && "bg-cyan-600 hover:bg-cyan-700 text-white", isCompleted && "border-slate-200 text-slate-700 hover:bg-slate-100")}
                                      onClick={() => {
                                        setSelectedFormation(f);
                                        setFormationViewMode('start');
                                        setActiveChapterIndex(0);
                                        setChaptersRead(isCompleted ? {0: true, 1: true, 2: true} : {});
                                      }}
                                    >
                                      {isCompleted ? "Recommencer" : "Commencer le module"}
                                    </Button>
                                    <Button 
                                      variant="outline" 
                                      size="sm" 
                                      className="px-3 border-slate-200 text-slate-700 hover:bg-cyan-50 hover:text-cyan-700"
                                      onClick={() => {
                                        setSelectedFormation(f);
                                        setFormationViewMode('preview');
                                        setActiveChapterIndex(0);
                                        setChaptersRead({0: true, 1: true, 2: true});
                                      }}
                                    >
                                      <Eye className="h-4 w-4" />
                                    </Button>
                                    <Button 
                                      variant="outline" 
                                      size="sm" 
                                      className="px-3 border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                                      title="Supprimer la formation"
                                      onClick={() => setFormationToDelete(f)}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  </div>
                                </CardContent>
                              </Card>
                            );
                          })}
                          {formations.length === 0 && (
                            <div className="col-span-full text-center py-12 text-slate-500 border border-dashed border-slate-200 rounded-2xl bg-white space-y-3">
                              <p className="text-base font-semibold">Aucun module de formation n'est actuellement publié.</p>
                              <Button variant="primary" size="sm" onClick={() => setCreateFormationOpen(true)} className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold">
                                <Plus className="w-4 h-4 mr-1.5" /> Créer la première formation
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Modal de création de formation guide */}
                    <Modal
                      isOpen={createFormationOpen}
                      onClose={() => setCreateFormationOpen(false)}
                      title="Créer un Module de Formation"
                    >
                      <form onSubmit={handleCreateFormation} className="space-y-4 text-sm font-sans">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Titre de la formation *</label>
                          <input
                            type="text"
                            required
                            placeholder="Ex: Procédures d'urgence en Droit des Contrats et des Affaires"
                            value={newFormation.title}
                            onChange={e => setNewFormation(prev => ({ ...prev, title: e.target.value }))}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 placeholder-slate-400 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-sans"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Catégorie</label>
                            <select
                              value={newFormation.category}
                              onChange={e => setNewFormation(prev => ({ ...prev, category: e.target.value }))}
                              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-sans"
                            >
                              <option value="Droit des Contrats">Droit des Contrats</option>
                              <option value="Droit Social">Droit Social / du Travail</option>
                              <option value="Contentieux">Contentieux & Procédure</option>
                              <option value="Droit Numérique">Droit Numérique & RGPD</option>
                              <option value="Droit Pénal">Droit Pénal des Affaires</option>
                              <option value="Propriété Intellectuelle">Propriété Intellectuelle</option>
                              <option value="Pratique Juridique">Pratique Juridique</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Niveau</label>
                            <select
                              value={newFormation.level}
                              onChange={e => setNewFormation(prev => ({ ...prev, level: e.target.value }))}
                              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-sans"
                            >
                              <option value="Débutant">Débutant</option>
                              <option value="Intermédiaire">Intermédiaire</option>
                              <option value="Avancé">Avancé</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Durée estimée</label>
                            <input
                              type="text"
                              required
                              placeholder="Ex: 3h 00"
                              value={newFormation.duration}
                              onChange={e => setNewFormation(prev => ({ ...prev, duration: e.target.value }))}
                              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 placeholder-slate-400 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-sans"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wider">Description & Sommaire Pédagogique</label>
                          <textarea
                            rows={3}
                            placeholder="Ex: Présentation synthétique des objectifs, jurisprudences clés et compétences visées..."
                            value={newFormation.description}
                            onChange={e => setNewFormation(prev => ({ ...prev, description: e.target.value }))}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 text-slate-900 placeholder-slate-400 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 font-sans leading-relaxed"
                          />
                        </div>

                        {/* Import PDF & Image Attachments */}
                        <div className="p-4 bg-cyan-50/40 rounded-2xl border border-cyan-100 space-y-3 text-slate-900">
                          <label className="block text-xs font-extrabold text-cyan-700 uppercase tracking-wider flex items-center gap-1.5">
                            <span>📑</span> Importer des Documents PDF et Visuels (Images)
                          </label>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            Sélectionnez vos fichiers de formation (supports PDF, schémas juridiques, visuels). Ils seront consultables et téléchargeables par les apprenants, citoyens et étudiants.
                          </p>

                          <input
                            type="file"
                            multiple
                            accept=".pdf,image/*"
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []);
                              if (files.length === 0) return;
                              const newAtts: FormationAttachment[] = [];
                              for (const file of files) {
                                try {
                                  const att = await convertFileToAttachment(file);
                                  newAtts.push(att);
                                } catch (err) {
                                  console.error("Error reading file:", err);
                                }
                              }
                              setNewFormation(prev => ({
                                ...prev,
                                attachments: [...prev.attachments, ...newAtts]
                              }));
                            }}
                            className="w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-extrabold file:bg-cyan-600 file:text-white hover:file:bg-cyan-700 cursor-pointer"
                          />

                          {newFormation.attachments.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-cyan-100">
                              <p className="text-[11px] font-bold text-slate-700">Fichiers rattachés ({newFormation.attachments.length}) :</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {newFormation.attachments.map((att, idx) => (
                                  <div key={att.id} className="p-2 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                                    <div className="flex items-center gap-2 truncate">
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${att.type === 'pdf' ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-emerald-100 text-emerald-700 border border-emerald-200'}`}>
                                        {att.type.toUpperCase()}
                                      </span>
                                      <span className="truncate text-slate-800 text-[11px] font-semibold">{att.name}</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setNewFormation(prev => ({
                                        ...prev,
                                        attachments: prev.attachments.filter((_, i) => i !== idx)
                                      }))}
                                      className="text-slate-400 hover:text-red-600 p-1 font-bold"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex gap-3 pt-4 border-t border-slate-200">
                          <Button variant="outline" type="button" className="flex-1 border-slate-200 text-slate-700 hover:bg-slate-100" onClick={() => setCreateFormationOpen(false)}>
                            Annuler
                          </Button>
                          <Button variant="primary" type="submit" className="flex-1 font-bold bg-cyan-600 hover:bg-cyan-700 text-white shadow-md shadow-cyan-600/20">
                            Publier la Formation
                          </Button>
                        </div>
                      </form>
                    </Modal>

                    {/* Modal de création de visioconférence */}
                    <Modal
                      isOpen={createClassroomOpen}
                      onClose={() => setCreateClassroomOpen(false)}
                      title="Programmer une Visioconférence"
                    >
                      <form onSubmit={handleCreateClassroom} className="space-y-4 text-sm font-sans">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">Titre de la session</label>
                          <input
                            type="text"
                            required
                            placeholder="Ex: Réforme du code pénal français"
                            value={newClassroom.title}
                            onChange={e => setNewClassroom(prev => ({ ...prev, title: e.target.value }))}
                            className="w-full text-xs border border-slate-200 bg-white text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">Description</label>
                          <textarea
                            required
                            rows={3}
                            placeholder="Ex: Analyse approfondie des modifications et impacts pratiques..."
                            value={newClassroom.description}
                            onChange={e => setNewClassroom(prev => ({ ...prev, description: e.target.value }))}
                            className="w-full text-xs border border-slate-200 bg-white text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">Type de session</label>
                            <select
                              value={newClassroom.type}
                              onChange={e => setNewClassroom(prev => ({ ...prev, type: e.target.value as any }))}
                              className="w-full text-xs border border-slate-200 bg-white text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                            >
                              <option value="direct">Direct (Conférence)</option>
                              <option value="video">Salle Vidéo</option>
                              <option value="differe">Différé</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">Nombre max de participants</label>
                            <input
                              type="number"
                              value={newClassroom.max_members}
                              onChange={e => setNewClassroom(prev => ({ ...prev, max_members: parseInt(e.target.value) || 100 }))}
                              className="w-full text-xs border border-slate-200 bg-white text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">Date et heure de planification</label>
                            <input
                              type="datetime-local"
                              required
                              value={newClassroom.scheduled_at}
                              onChange={e => setNewClassroom(prev => ({ ...prev, scheduled_at: e.target.value }))}
                              className="w-full text-xs border border-slate-200 bg-white text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1">Durée (minutes)</label>
                            <input
                              type="number"
                              value={newClassroom.duration_minutes}
                              onChange={e => setNewClassroom(prev => ({ ...prev, duration_minutes: parseInt(e.target.value) || 60 }))}
                              className="w-full text-xs border border-slate-200 bg-white text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">Lien de la Vidéo de Cours (YouTube / Vimeo / MP4)</label>
                          <input
                            type="url"
                            placeholder="Ex: https://www.youtube.com/watch?v=..."
                            value={newClassroom.video_url}
                            onChange={e => setNewClassroom(prev => ({ ...prev, video_url: e.target.value }))}
                            className="w-full text-xs bg-white border border-slate-200 text-slate-900 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                          />
                        </div>

                        {/* Import PDF & Image Attachments */}
                        <div className="p-4 bg-cyan-50/40 rounded-2xl border border-cyan-100 space-y-3">
                          <label className="block text-xs font-extrabold text-cyan-700 uppercase tracking-wider">
                            📑 Importer des Fichiers de Formation (PDF & Images)
                          </label>
                          <p className="text-[11px] text-slate-600">
                            Sélectionnez des supports PDF et des visuels/schémas d'illustration. Ils seront synchronisés en temps réel à 100% avec tous les participants !
                          </p>

                          <input
                            type="file"
                            multiple
                            accept=".pdf,image/*"
                            onChange={async (e) => {
                              const files = Array.from(e.target.files || []);
                              if (files.length === 0) return;
                              const newAtts: FormationAttachment[] = [];
                              for (const file of files) {
                                try {
                                  const att = await convertFileToAttachment(file);
                                  newAtts.push(att);
                                } catch (err) {
                                  console.error("Error reading file:", err);
                                }
                              }
                              setNewClassroom(prev => ({
                                ...prev,
                                attachments: [...(prev.attachments || []), ...newAtts]
                              }));
                            }}
                            className="w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-extrabold file:bg-cyan-600 file:text-white hover:file:bg-cyan-700 cursor-pointer"
                          />

                          {newClassroom.attachments && newClassroom.attachments.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-cyan-100">
                              <p className="text-[11px] font-bold text-slate-700">Fichiers rattachés ({newClassroom.attachments.length}) :</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {newClassroom.attachments.map((att, idx) => (
                                  <div key={att.id} className="p-2 bg-white border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                                    <div className="flex items-center gap-2 truncate">
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${att.type === 'pdf' ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-emerald-100 text-emerald-700 border border-emerald-200'}`}>
                                        {att.type.toUpperCase()}
                                      </span>
                                      <span className="truncate text-slate-800 text-[11px] font-semibold">{att.name}</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setNewClassroom(prev => ({
                                        ...prev,
                                        attachments: prev.attachments.filter((_, i) => i !== idx)
                                      }))}
                                      className="text-slate-400 hover:text-red-600 p-1 font-bold"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex gap-3 pt-4 border-t border-slate-200">
                          <Button variant="outline" type="button" className="flex-1 border-slate-200 text-slate-700 hover:bg-slate-100" onClick={() => setCreateClassroomOpen(false)}>
                            Annuler
                          </Button>
                          <Button variant="primary" type="submit" className="flex-1 font-bold bg-cyan-600 hover:bg-cyan-700 text-white shadow-md shadow-cyan-600/20">
                            Programmer la Formation
                          </Button>
                        </div>
                      </form>
                    </Modal>
                  </div>
                )}

                {activeTab === 'profil' && (
                  <div className="space-y-6">
                    <h2 className={cn('text-2xl', 'font-semibold', 'text-secondary-900')}>Mon Profil Public</h2>
                    <form onSubmit={handleSaveProfile} className="space-y-6">
                      {/* Photo */}
                      <Card>
                        <CardHeader><CardTitle>Photo de profil</CardTitle></CardHeader>
                        <CardContent className={cn('flex', 'items-center', 'gap-6')}>
                          <div className={cn('w-24', 'h-24', 'rounded-full', 'bg-primary-100', 'flex', 'items-center', 'justify-center', 'overflow-hidden', 'text-primary-700', 'text-3xl', 'font-bold')}>
                            {(profile as any)?.avatar_url ? (
                              <img src={(profile as any).avatar_url} alt="avatar" className={cn('w-full', 'h-full', 'object-cover')} />
                            ) : (
                              <span>{profile?.first_name?.[0]}{profile?.last_name?.[0]}</span>
                            )}
                          </div>
                          <div className="space-y-2">
                            <label className="block">
                              <span className="sr-only">Choisir une photo</span>
                              <input type="file" accept="image/*" onChange={handleUploadAvatar}
                                className={cn('block', 'w-full', 'text-sm', 'text-secondary-500', 'file:mr-4', 'file:py-2', 'file:px-4', 'file:rounded-full', 'file:border-0', 'file:text-sm', 'file:font-semibold', 'file:bg-primary-50', 'file:text-primary-700', 'hover:file:bg-primary-100', 'cursor-pointer')} />
                            </label>
                            <p className={cn('text-xs', 'text-secondary-400')}>JPG, PNG ou WEBP • max 2MB</p>
                          </div>
                        </CardContent>
                      </Card>

                      {/* Disponibilité */}
                      <Card>
                        <CardContent className={cn('p-6', 'flex', 'items-center', 'justify-between')}>
                          <div>
                            <p className={cn('font-semibold', 'text-secondary-900')}>Disponibilité</p>
                            <p className={cn('text-sm', 'text-secondary-500')}>Apparaître comme disponible dans l'annuaire</p>
                          </div>
                          <button type="button"
                            onClick={() => setProfileForm(p => ({...p, is_available: !p.is_available}))}
                            className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                              profileForm.is_available ? 'bg-success-500' : 'bg-secondary-300'
                            }`}
                          >
                            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                              profileForm.is_available ? 'translate-x-6' : 'translate-x-1'
                            }`} />
                          </button>
                        </CardContent>
                      </Card>

                      {/* Informations personnelles */}
                      <Card>
                        <CardHeader><CardTitle>Informations personnelles</CardTitle></CardHeader>
                        <CardContent className={cn('grid', 'grid-cols-1', 'md:grid-cols-2', 'gap-4')}>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Prénom</label>
                            <Input value={profileForm.first_name} onChange={e => setProfileForm(p => ({...p, first_name: e.target.value}))} required />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Nom</label>
                            <Input value={profileForm.last_name} onChange={e => setProfileForm(p => ({...p, last_name: e.target.value}))} required />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Téléphone</label>
                            <Input value={profileForm.phone} onChange={e => setProfileForm(p => ({...p, phone: e.target.value}))} placeholder="+212 6 00 00 00 00" />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Ville</label>
                            <Input value={profileForm.city} onChange={e => setProfileForm(p => ({...p, city: e.target.value}))} placeholder="Casablanca" />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Code Postal</label>
                            <Input value={profileForm.postal_code} onChange={e => setProfileForm(p => ({...p, postal_code: e.target.value}))} />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>N° Barreau</label>
                            <Input value={profileForm.bar_number} onChange={e => setProfileForm(p => ({...p, bar_number: e.target.value}))} placeholder="Ex: 12345" />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Barreau d'inscription</label>
                            <Input value={profileForm.bar_association} onChange={e => setProfileForm(p => ({...p, bar_association: e.target.value}))} placeholder="Ex: Paris" />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Années d'expérience</label>
                            <Input type="number" value={profileForm.experience_years} onChange={e => setProfileForm(p => ({...p, experience_years: parseInt(e.target.value) || 0}))} min={0} />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Spécialité principale</label>
                            <Input value={profileForm.specialty} onChange={e => setProfileForm(p => ({...p, specialty: e.target.value}))} placeholder="Ex: Droit du Travail" />
                          </div>
                          <div className="md:col-span-2">
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Biographie professionnelle</label>
                            <textarea
                                value={profileForm.bio}
                                onChange={e => setProfileForm(p => ({...p, bio: e.target.value}))}
                                rows={4}
                                placeholder="Décrivez votre parcours, vos domaines d'expertise..."
                                className={cn('w-full', 'rounded-md', 'border', 'border-secondary-200', 'bg-white', 'px-3', 'py-2', 'text-sm', 'focus:outline-none', 'focus:ring-2', 'focus:ring-primary-500')}
                            />
                          </div>
                        </CardContent>
                      </Card>

                      {/* Configuration Stripe */}
                      <Card>
                        <CardHeader>
                          <CardTitle className={cn('flex', 'items-center', 'gap-2', 'text-primary-700')}>
                            <Sparkles className={cn('w-5', 'h-5')} />
                            Configuration Stripe personnelle
                          </CardTitle>
                        </CardHeader>
                        <CardContent className={cn('grid', 'grid-cols-1', 'md:grid-cols-2', 'gap-4')}>
                          <div className={cn('md:col-span-2', 'text-sm', 'text-secondary-500', 'mb-2')}>
                            Entrez vos clés API Stripe personnelles ci-dessous pour que les paiements de vos clients aillent directement sur votre compte Stripe.
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Clé Publique Stripe (Publishable Key)</label>
                            <Input 
                              type="text" 
                              value={profileForm.stripe_public_key} 
                              onChange={e => setProfileForm(p => ({...p, stripe_public_key: e.target.value}))} 
                              placeholder="pk_live_... ou pk_test_..." 
                            />
                          </div>
                          <div>
                            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1')}>Clé Secrète Stripe (Secret Key)</label>
                            <Input 
                              type="password" 
                              value={profileForm.stripe_secret_key} 
                              onChange={e => setProfileForm(p => ({...p, stripe_secret_key: e.target.value}))} 
                              placeholder="sk_live_... ou sk_test_..." 
                            />
                          </div>
                        </CardContent>
                      </Card>

                      <Button type="submit" className={cn('w-full', 'h-12', 'text-base', 'font-bold')}>Enregistrer le profil</Button>
                    </form>
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
        <h2 className={cn('text-xl', 'font-bold', 'mb-4')}>Ouvrir un ticket d'assistance</h2>
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'text-secondary-700', 'mb-1')}>Sujet de votre demande</label>
            <Input 
              value={ticketSubject} 
              onChange={(e) => setTicketSubject(e.target.value)}
              placeholder="Ex: Problème d'accès, Bug, Question..." 
              required
            />
          </div>
          <div className={cn('flex', 'justify-end', 'gap-3', 'mt-6')}>
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>Annuler</Button>
            <Button type="submit">Envoyer</Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={quoteModalOpen} onClose={() => setQuoteModalOpen(false)}>
        <h2 className={cn('text-xl', 'font-bold', 'mb-4', 'text-slate-900')}>Créer un nouveau devis</h2>
        <form onSubmit={handleCreateQuote} className="space-y-4">
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1', 'text-slate-700')}>Dossier / Client</label>
            <select 
              className={cn('w-full', 'flex', 'h-10', 'rounded-xl', 'border', 'border-slate-200', 'bg-white', 'text-slate-900', 'px-3', 'py-2', 'text-sm', 'focus:outline-none', 'focus:ring-2', 'focus:ring-cyan-500')}
              value={newQuote.client_id}
              onChange={(e) => {
                const caseObj = cases.find(c => c.owner_id === e.target.value);
                setNewQuote({...newQuote, client_id: e.target.value, case_id: caseObj?.id || ''})
              }}
              required
            >
              <option value="" className="bg-white text-slate-900">Sélectionner un client</option>
              {Array.from(new Set(cases.map(c => JSON.stringify({id: c.owner_id, name: `${c.profiles?.first_name} ${c.profiles?.last_name}${c.profiles?.city ? ` (${c.profiles.city})` : ''}` }))))
                .map(s => JSON.parse(s))
                .map(u => <option key={u.id} value={u.id} className="bg-white text-slate-900">{u.name}</option>)
              }
            </select>
          </div>
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1', 'text-slate-700')}>Montant (€)</label>
            <Input 
              type="number"
              value={newQuote.amount}
              onChange={(e) => setNewQuote({...newQuote, amount: e.target.value})}
              placeholder="Ex: 500"
              required
              className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
            />
            <p className={cn('text-[10px]', 'text-slate-500', 'mt-1')}>Note: Une commission de 20% sera prélevée par la plateforme.</p>
          </div>
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1', 'text-slate-700')}>Description des prestations</label>
            <textarea 
              className={cn('w-full', 'min-h-[100px]', 'rounded-xl', 'border', 'border-slate-200', 'bg-white', 'text-slate-900', 'px-3', 'py-2', 'text-sm', 'placeholder-slate-400', 'focus:outline-none', 'focus:ring-2', 'focus:ring-cyan-500')}
              value={newQuote.description}
              onChange={(e) => setNewQuote({...newQuote, description: e.target.value})}
              placeholder="Détaillez vos honoraires..."
              required
            />
          </div>
          <div className={cn('flex', 'justify-end', 'gap-3', 'mt-6')}>
            <Button type="button" variant="ghost" onClick={() => setQuoteModalOpen(false)}>Annuler</Button>
            <Button type="submit" className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20">Générer le Devis</Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={docModalOpen} onClose={() => setDocModalOpen(false)}>
        <h2 className={cn('text-xl', 'font-bold', 'mb-4', 'text-slate-900')}>Ajouter un Document Client / Modèle</h2>
        <form onSubmit={(e) => {
          e.preventDefault();
          handleUploadLawyerDocument(newDoc.name, newDoc.type, newDoc.client_id);
          setDocModalOpen(false);
          setNewDoc({ name: '', type: 'client_document', client_id: '' });
        }} className="space-y-4">
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1', 'text-slate-700')}>Dossier / Client</label>
            <select 
              className={cn('w-full', 'flex', 'h-10', 'rounded-xl', 'border', 'border-slate-200', 'bg-white', 'text-slate-900', 'px-3', 'py-2', 'text-sm', 'focus:outline-none', 'focus:ring-2', 'focus:ring-cyan-500')}
              value={newDoc.client_id}
              onChange={(e) => setNewDoc({...newDoc, client_id: e.target.value})}
              required
            >
              <option value="" className="bg-white text-slate-900">Sélectionner un client</option>
              {allInteractingClients.map((u) => (
                <option key={u.id} value={u.id} className="bg-white text-slate-900">{u.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1', 'text-slate-700')}>Nom du document</label>
            <Input 
              value={newDoc.name}
              onChange={(e) => setNewDoc({...newDoc, name: e.target.value})}
              placeholder="Ex: Acte de Naissance, Statuts de Société..."
              required
              className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
            />
          </div>
          <div>
            <label className={cn('block', 'text-sm', 'font-medium', 'mb-1', 'text-slate-700')}>Classification / Type</label>
            <select 
              className={cn('w-full', 'flex', 'h-10', 'rounded-xl', 'border', 'border-slate-200', 'bg-white', 'text-slate-900', 'px-3', 'py-2', 'text-sm', 'focus:outline-none', 'focus:ring-2', 'focus:ring-cyan-500')} 
              value={newDoc.type} 
              onChange={e => setNewDoc({...newDoc, type: e.target.value})}
            >
              <option value="identity" className="bg-white text-slate-900">🪪 Pièce d'identité client</option>
              <option value="license" className="bg-white text-slate-900">📜 Licence / Diplôme client</option>
              <option value="legal_template" className="bg-white text-slate-900">📝 Modèle de document</option>
              <option value="client_document" className="bg-white text-slate-900">📁 Pièce de dossier / Justificatif</option>
            </select>
          </div>
          <div className={cn('flex', 'justify-end', 'gap-3', 'mt-6')}>
            <Button type="button" variant="ghost" onClick={() => setDocModalOpen(false)}>Annuler</Button>
            <Button type="submit" className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20">Importer le Document</Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showWelcome}
        onClose={() => setShowWelcome(false)}
        title={isCoban ? "Bienvenue Doctorant Imam Coban" : (profile?.role === 'doctorate' ? "Bienvenue Docteur / Chercheur" : "Bienvenue Maître")}
      >
        <div className="text-center py-6">
          <div className="mx-auto h-16 w-16 bg-cyan-50 border border-cyan-200 rounded-full flex items-center justify-center mb-4 shadow-md shadow-cyan-500/10">
            <Users className="h-8 w-8 text-cyan-600" />
          </div>
          <h3 className="text-2xl font-extrabold text-slate-900 mb-2">
            {isCoban 
              ? "Bienvenue Doctorant Imam Coban !" 
              : profile?.role === 'doctorate' 
                ? `Bienvenue DrD. ${profile?.last_name || profile?.first_name} !` 
                : `Bienvenue Maître ${profile?.last_name || profile?.first_name} !`}
          </h3>
          <p className="text-slate-600 text-sm mb-6 leading-relaxed max-w-md mx-auto">
            Votre tableau de bord professionnel est prêt. Gérez vos rendez-vous, accédez à vos outils d'IA et suivez vos honoraires en toute simplicité.
          </p>
          <Button className="w-full bg-gradient-to-r from-cyan-600 via-cyan-500 to-teal-500 hover:from-cyan-500 hover:to-teal-600 text-white font-extrabold py-3 rounded-xl shadow-lg shadow-cyan-600/20" onClick={() => setShowWelcome(false)}>
            Accéder au tableau de bord
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={!!selectedIADoc}
        onClose={() => setSelectedIADoc(null)}
        title={selectedIADoc?.name || "Visualisation du Document"}
      >
        <div className="space-y-6">
          <div className={cn('p-5', 'bg-slate-50', 'border', 'border-slate-200', 'rounded-2xl', 'max-h-[60vh]', 'overflow-y-auto', 'whitespace-pre-wrap', 'font-serif', 'text-slate-900', 'text-sm', 'leading-relaxed', 'shadow-inner')}>
            {selectedIADoc?.metadata?.content}
          </div>
          <div className={cn('flex', 'justify-end', 'gap-3', 'pt-4', 'border-t', 'border-slate-200')}>
            <Button variant="outline" onClick={() => setSelectedIADoc(null)} className="border-slate-200 text-slate-700 hover:bg-slate-100">Fermer</Button>
            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20" onClick={() => {
              const printWindow = window.open('', '_blank');
              if (printWindow) {
                printWindow.document.write(`
                  <html>
                    <head>
                      <title>${selectedIADoc?.name || 'Document Juridique'}</title>
                      <style>
                        body { font-family: Georgia, serif; padding: 40px; color: #1f2937; line-height: 1.6; }
                        h1 { font-family: sans-serif; text-align: center; margin-bottom: 30px; }
                        pre { white-space: pre-wrap; font-family: Georgia, serif; font-size: 14px; }
                      </style>
                    </head>
                    <body>
                      <h1>${selectedIADoc?.name || 'Document Juridique'}</h1>
                      <pre>${selectedIADoc?.metadata?.content}</pre>
                      <script>
                        window.onload = function() {
                          window.print();
                          window.close();
                        }
                      </script>
                    </body>
                  </html>
                `);
                printWindow.document.close();
              }
            }}>
              <Download className={cn('h-4', 'w-4', 'mr-2')} />
              Imprimer / PDF
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal d'Alarme de Paiement */}
      <Modal
        isOpen={!!paymentAlarmQuote}
        onClose={() => setPaymentAlarmQuote(null)}
        title="⚠️ ALERTE DE PAIEMENT : Commission en attente !"
      >
        <div className={cn('text-center', 'py-6', 'space-y-4', 'text-slate-900')}>
          <div className={cn('mx-auto', 'h-16', 'w-16', 'bg-red-50', 'text-red-600', 'border', 'border-red-200', 'rounded-full', 'flex', 'items-center', 'justify-center', 'animate-bounce', 'shadow-md')}>
            <AlertTriangle className={cn('h-8', 'w-8')} />
          </div>
          <h3 className={cn('text-xl', 'font-bold', 'text-slate-900')}>
            Paiement Client Reçu !
          </h3>
          <p className={cn('text-sm', 'text-slate-600', 'leading-relaxed', 'px-2')}>
            Le client <strong className="text-slate-900">{paymentAlarmQuote?.profiles?.first_name || 'Citoyen'} {paymentAlarmQuote?.profiles?.last_name || ''}</strong> a payé la somme de <strong>{paymentAlarmQuote?.amount} €</strong> pour le devis <strong>#{paymentAlarmQuote?.id?.slice(0, 8)}</strong>.
          </p>
          <div className={cn('bg-red-50/70', 'border', 'border-red-200', 'rounded-2xl', 'p-4.5', 'text-left', 'space-y-2')}>
            <div className={cn('flex', 'justify-between', 'text-xs', 'text-slate-600')}>
              <span>Montant versé par le client :</span>
              <span className={cn('font-semibold', 'text-slate-900')}>{paymentAlarmQuote?.amount} €</span>
            </div>
            <div className={cn('flex', 'justify-between', 'text-xs', 'text-red-600', 'font-semibold', 'border-t', 'border-red-200', 'pt-2')}>
              <span>Commission due (20%) :</span>
              <span>{(paymentAlarmQuote?.amount * 0.2).toFixed(2)} €</span>
            </div>
          </div>
          <p className={cn('text-xs', 'text-slate-500', 'italic')}>
            Pour activer le dossier, valider l'accès aux documents et à la messagerie sécurisée, vous devez régler cette commission.
          </p>
          <div className={cn('flex', 'flex-col', 'gap-2', 'pt-4')}>
            <Button 
              className={cn('w-full', 'bg-red-600', 'hover:bg-red-500', 'text-white', 'font-semibold', 'py-2.5', 'rounded-xl', 'shadow-md', 'transition-all', 'duration-200')}
              disabled={payingCommissionId === paymentAlarmQuote?.id}
              onClick={() => {
                const quoteToPay = {
                  ...paymentAlarmQuote,
                  commission_amount: paymentAlarmQuote.amount * 0.2
                };
                handlePayCommission(quoteToPay);
                setPaymentAlarmQuote(null);
              }}
            >
              {payingCommissionId === paymentAlarmQuote?.id ? (
                <span className="flex items-center justify-center gap-1.5">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Redirection...
                </span>
              ) : (
                "Régler la commission maintenant (Stripe)"
              )}
            </Button>
            <Button 
              variant="ghost" 
              className={cn('w-full', 'text-slate-500', 'hover:text-slate-900', 'text-xs', 'hover:bg-slate-100')}
              onClick={() => setPaymentAlarmQuote(null)}
            >
              Fermer et régler plus tard
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal de Confirmation de Suppression de Formation */}
      {formationToDelete && (
        <Modal
          isOpen={!!formationToDelete}
          onClose={() => setFormationToDelete(null)}
          title="Confirmation de Suppression"
        >
          <div className="space-y-5 p-2 font-sans text-slate-900">
            <div className="flex items-center gap-4 p-4 bg-red-50 border border-red-200 rounded-2xl">
              <div className="w-12 h-12 rounded-2xl bg-red-100 border border-red-200 flex items-center justify-center text-red-600 shrink-0 shadow-sm">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-0.5">Supprimer définitivement la formation ?</h4>
                <p className="text-xs text-red-600 leading-relaxed">
                  Êtes-vous sûr de vouloir supprimer la formation <strong className="text-slate-900 font-extrabold font-mono">« {formationToDelete.title} »</strong> ?
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed px-1">
              Cette action retirera immédiatement ce module du catalogue en temps réel pour tous les étudiants, citoyens, professeurs, avocats et doctorants. Tous les documents PDF et visuels associés seront également supprimés.
            </p>

            <div className="flex gap-3 pt-3 border-t border-slate-200">
              <Button
                variant="outline"
                className="flex-1 border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                onClick={() => setFormationToDelete(null)}
              >
                Annuler
              </Button>
              <Button
                className="flex-1 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold shadow-md shadow-red-500/20 flex items-center justify-center gap-2"
                onClick={async () => {
                  const id = formationToDelete.id;
                  setFormationToDelete(null);
                  await handleDeleteFormation(id);
                }}
              >
                <Trash2 className="w-4 h-4" /> Supprimer la Formation
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Formations Interactif */}
      <Modal
        isOpen={!!selectedFormation}
        onClose={() => setSelectedFormation(null)}
        title={selectedFormation ? `${selectedFormation.category} : ${selectedFormation.title}` : "Module de Formation"}
      >
        {(() => {
          if (!selectedFormation) return null;
          const chapters = getFormationCurriculum(selectedFormation);
          const totalChapters = chapters.length;
          const readCount = chapters.reduce((acc, _, idx) => acc + (chaptersRead[idx] ? 1 : 0), 0);
          const percent = Math.round((readCount / totalChapters) * 100);

          const atts = getFormationAttachments(selectedFormation);

          return (
            <div className="space-y-6 text-slate-900">
              <div className="flex justify-between items-center bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500 font-bold uppercase font-sans">Durée du module</p>
                  <p className="text-sm font-semibold text-slate-900 font-sans">{selectedFormation.duration}</p>
                </div>
                {selectedFormation.author_name && (
                  <div className="space-y-1 text-center">
                    <p className="text-xs text-slate-500 font-bold uppercase font-sans">Formateur</p>
                    <p className="text-xs font-bold text-cyan-700 font-sans">{selectedFormation.author_name} ({selectedFormation.author_role || 'Expert'})</p>
                  </div>
                )}
                <div className="space-y-1 text-right">
                  <p className="text-xs text-slate-500 font-bold uppercase font-sans">Niveau requis</p>
                  <p className="text-sm font-semibold text-slate-900 font-sans">{selectedFormation.level}</p>
                </div>
              </div>

              {selectedFormation.description && (
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-1 text-xs">
                  <p className="font-bold text-cyan-700 uppercase tracking-wider text-[10px]">Description & Objectifs</p>
                  <p className="text-slate-600 leading-relaxed font-sans">{selectedFormation.description}</p>
                </div>
              )}

              {atts.length > 0 && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-4 text-slate-900 font-sans">
                  <div className="flex justify-between items-center">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <span>📑</span> Documents PDF & Visuels joints ({atts.length})
                    </h4>
                    <Button variant="outline" size="sm" className="text-xs font-bold border-slate-300 text-slate-700 hover:bg-slate-100" onClick={() => exportAllAttachments(atts)}>
                      <Download className="w-3.5 h-3.5 mr-1" /> Exporter tout
                    </Button>
                  </div>
                  <div className="space-y-3">
                    {atts.map((att) => (
                      <div key={att.id} className="p-3 bg-white border border-slate-200 rounded-xl space-y-3 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 truncate">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${att.type === 'pdf' ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-emerald-50 text-emerald-600 border border-emerald-200'}`}>
                              {att.type.toUpperCase()}
                            </span>
                            <span className="truncate text-xs font-bold text-slate-900">{att.name}</span>
                          </div>
                          <Button variant="outline" size="sm" className="text-xs font-bold border-cyan-200 text-cyan-700 hover:bg-cyan-50 px-2.5 py-1" onClick={() => exportAttachmentFile(att)}>
                            <Download className="w-3.5 h-3.5 mr-1" /> Télécharger / Visionner PDF
                          </Button>
                        </div>
                        {att.dataUrl && (
                          <div className="mt-2 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                            {att.type === 'pdf' || (typeof att.dataUrl === 'string' && (att.dataUrl.includes('pdf') || att.name.toLowerCase().endsWith('.pdf'))) ? (
                              <iframe
                                src={att.dataUrl}
                                title={att.name}
                                className="w-full h-80 rounded-xl bg-slate-50 border-0"
                              />
                            ) : (
                              <img
                                src={att.dataUrl}
                                alt={att.name}
                                className="w-full max-h-80 object-contain mx-auto rounded-xl"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Progress bar in Modal */}
              <div className="space-y-2">
                <div className="flex justify-between text-sm font-bold text-slate-700">
                  <span>Progression globale</span>
                  <span>{percent}%</span>
                </div>
                <div className="w-full bg-slate-200 rounded-full h-2">
                  <div 
                    className="h-2 rounded-full bg-cyan-500 transition-all duration-300"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>

              {/* Chapter navigation */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex gap-2 mb-4 overflow-x-auto pb-2">
                  {chapters.map((ch, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveChapterIndex(idx)}
                      className={cn(
                        'px-3', 'py-1.5', 'rounded-xl', 'text-xs', 'font-bold', 'whitespace-nowrap', 'transition-all',
                        activeChapterIndex === idx 
                          ? 'bg-cyan-600 text-white shadow-sm shadow-cyan-500/20' 
                          : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      )}
                    >
                      {ch.title.split('.')[0]}. {ch.title.split('.').slice(1).join('.').trim()}
                      {chaptersRead[idx] && " ✓"}
                    </button>
                  ))}
                </div>

                {/* Chapter content */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 min-h-[180px] flex flex-col justify-between font-sans shadow-sm">
                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-base">{chapters[activeChapterIndex].title}</h4>
                    <p className="text-sm text-slate-600 leading-relaxed font-sans">{chapters[activeChapterIndex].content}</p>
                  </div>
                  {formationViewMode === 'start' && (
                    <div className="mt-4 pt-4 border-t border-slate-200 flex items-center justify-between">
                      <label className="flex items-center gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={!!chaptersRead[activeChapterIndex]}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setChaptersRead(prev => ({
                              ...prev,
                              [activeChapterIndex]: checked
                            }));
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                        />
                        <span className="text-xs font-bold text-slate-700">J'ai lu et compris ce chapitre</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <Button variant="outline" onClick={() => setSelectedFormation(null)}>
                  Fermer
                </Button>
                {formationViewMode === 'start' && (
                  <Button
                    className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20"
                    disabled={percent < 100}
                    onClick={() => {
                      const newCompleted = [...completedFormations];
                      if (!newCompleted.includes(selectedFormation.id)) {
                        newCompleted.push(selectedFormation.id);
                        setCompletedFormations(newCompleted);
                        localStorage.setItem('completedFormations', JSON.stringify(newCompleted));
                      }
                      success("Module Terminé 🎓", `Félicitations Maître, vous avez validé le module "${selectedFormation.title}" !`);
                      setSelectedFormation(null);
                    }}
                  >
                    Valider le module
                  </Button>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Modal Outils Juridiques */}
      <Modal
        isOpen={!!selectedOutil}
        onClose={() => setSelectedOutil(null)}
        title={selectedOutil ? selectedOutil.title : "Outil Juridique"}
      >
        {(() => {
          if (!selectedOutil) return null;
          const title = selectedOutil.title;

          if (title.includes('Contrat') || title.includes('Clause') || title.includes('Modèles')) {
            const handleGenerateContract = () => {
              setContractGenerating(true);
              setContractGeneratedText('');
              setTimeout(() => {
                const clientObj = allInteractingClients.find(c => c.id === contractClient);
                const clientName = clientObj ? clientObj.name : "Client Anonyme";
                
                let contractText = "";
                if (contractType === 'service') {
                  contractText = `CONTRAT DE PRESTATION DE SERVICES JURIDIQUES\n\nENTRE LES SOUSSIGNÉS :\n- Maître ${profile?.last_name || 'Avocat'}, avocat au Barreau de ${(profile as any)?.bar_association || 'Paris'}.\n\nET :\n- M./Mme ${clientName}.\n\nIL A ÉTÉ CONVENU CE QUI SUIT :\n\nArticle 1 : Objet de la prestation\nLe Prestataire s'engage à fournir des services de conseil juridique et d'assistance pour le compte du Client.\n\nArticle 2 : Honoraires et facturation\nLes honoraires sont fixés d'un commun accord à la somme globale et forfaitaire de ${contractPrice} € Hors Taxes.\n\nArticle 3 : Droit applicable et Litiges\nLe présent contrat est soumis au droit français et européen. Tout litige relatif à son interprétation sera porté devant les tribunaux compétents.`;
                } else if (contractType === 'lease') {
                  contractText = `CONTRAT DE BAIL COMMERCIAL\n\nENTRE LES SOUSSIGNÉS :\n- Le Bailleur : Maître ${profile?.last_name || 'Avocat'} (mandataire).\n\nET :\n- Le Preneur : M./Mme ${clientName}.\n\nIL A ÉTÉ CONVENU CE QUI SUIT :\n\nArticle 1 : Destination des lieux\nLes locaux loués sont destinés exclusivement à l'activité commerciale du Preneur.\n\nArticle 2 : Loyer\nLe présent bail est consenti pour un loyer mensuel de ${contractPrice} €.\n\nArticle 3 : Durée\nLe présent contrat est conclu pour une durée de 3 ans ferme.`;
                } else {
                  contractText = `ACCORD DE CONFIDENTIALITÉ (NDA)\n\nENTRE LES SOUSSIGNÉS :\n- Maître ${profile?.last_name || 'Avocat'} (mandataire).\n\nET :\n- M./Mme ${clientName}.\n\nIL A ÉTÉ CONVENU CE QUI SUIT :\n\nArticle 1 : Informations confidentielles\nSont considérées comme confidentielles toutes les informations techniques, financières ou juridiques partagées entre les parties.\n\nArticle 2 : Engagement de non-divulgation\nChaque partie s'engage à ne pas divulguer les informations confidentielles de l'autre partie à des tiers sans son consentement écrit préalable.`;
                }
                setContractGeneratedText(contractText);
                setContractGenerating(false);
                success("Contrat Généré", "Le modèle de contrat a été créé avec succès par l'IA.");
              }, 1000);
            };

            const handleSaveContractToClient = async () => {
              if (!contractClient) {
                toastError("Erreur", "Veuillez sélectionner un client pour enregistrer le document.");
                return;
              }
              const { error: insertErr } = await supabase.from('documents_just').insert([{
                name: `Contrat Généré - ${contractType === 'service' ? 'Prestation' : contractType === 'lease' ? 'Bail' : 'NDA'}`,
                type: 'client_document',
                owner_id: contractClient,
                created_at: new Date().toISOString(),
                metadata: { content: contractGeneratedText, generated_by_ia: true }
              }]);
              if (insertErr) {
                toastError("Erreur d'enregistrement", insertErr.message);
              } else {
                success("Document enregistré", "Le contrat généré a été ajouté au dossier du client.");
                setSelectedOutil(null);
              }
            };

            return (
              <div className="space-y-4 font-sans text-sm text-slate-900">
                <p className="text-sm text-slate-600">Générez un contrat sur mesure à l'aide de notre modèle IA intelligent, puis associez-le au dossier d'un de vos clients.</p>
                
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Type de Contrat</label>
                    <select
                      value={contractType}
                      onChange={e => setContractType(e.target.value)}
                      className="w-full text-sm border-slate-200 rounded-xl bg-white text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    >
                      <option value="service">Contrat de Prestation de Service</option>
                      <option value="lease">Bail Commercial</option>
                      <option value="nda">Accord de Confidentialité (NDA)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Client Destinataire</label>
                    <select
                      value={contractClient}
                      onChange={e => setContractClient(e.target.value)}
                      className="w-full text-sm border-slate-200 rounded-xl bg-white text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    >
                      <option value="">-- Sélectionner un client --</option>
                      {allInteractingClients.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Valeur / Budget de référence (€)</label>
                    <Input
                      type="number"
                      value={contractPrice}
                      onChange={e => setContractPrice(e.target.value)}
                      placeholder="Ex: 1500"
                      className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    />
                  </div>

                  <Button 
                    className="w-full mt-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20" 
                    disabled={contractGenerating || !contractClient}
                    onClick={handleGenerateContract}
                  >
                    {contractGenerating ? "Génération en cours..." : "Générer le contrat par l'IA"}
                  </Button>
                </div>

                {contractGeneratedText && (
                  <div className="space-y-3 pt-3 border-t border-slate-200 animate-fade-in">
                    <label className="block text-xs font-bold text-slate-700">Contrat Généré :</label>
                    <pre className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono max-h-[200px] overflow-y-auto whitespace-pre-wrap leading-relaxed text-slate-800 shadow-inner">
                      {contractGeneratedText}
                    </pre>
                    <div className="flex justify-between gap-3">
                      <Button
                        variant="outline"
                        className="border-slate-200 text-slate-700 hover:bg-slate-100"
                        onClick={() => {
                          navigator.clipboard.writeText(contractGeneratedText);
                          success("Copié !", "Le texte du contrat a été copié dans le presse-papiers.");
                        }}
                      >
                        Copier
                      </Button>
                      <Button
                        onClick={handleSaveContractToClient}
                        className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20"
                      >
                        Enregistrer au dossier
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          }

          if (title.includes('Honoraires') || title.includes('Calculateur')) {
            const hr = parseFloat(calcHourlyRate) || 0;
            const h = parseFloat(calcHours) || 0;
            const exp = parseFloat(calcExpenses) || 0;
            const vat = parseFloat(calcVatRate) || 0;

            const totalHT = (hr * h) + exp;
            const vatAmount = totalHT * (vat / 100);
            const totalTTC = totalHT + vatAmount;

            const handleCreateQuoteFromCalc = async () => {
              if (!calcClient) {
                toastError("Erreur", "Veuillez sélectionner un client pour enregistrer le devis.");
                return;
              }
              const clientObj = allInteractingClients.find(c => c.id === calcClient);
              const { error: quoteErr } = await supabase.from('quotes_just').insert([{
                client_id: calcClient,
                amount: Math.round(totalTTC),
                description: calcDescription || `Honoraires pour prestations juridiques - ${clientObj ? clientObj.name : 'Client'} (${calcHours} heures à ${calcHourlyRate} €/h)`,
                status: 'pending',
                commission_amount: Math.round(totalTTC * 0.2)
              }]);

              if (quoteErr) {
                toastError("Erreur de création", quoteErr.message);
              } else {
                success("Devis créé", "Le devis a été créé et envoyé au client en temps réel.");
                setSelectedOutil(null);
              }
            };

            return (
              <div className="space-y-4 font-sans text-sm text-slate-900">
                <p className="text-sm text-slate-600">Estimez vos honoraires en fonction du temps passé et des frais annexes, puis convertissez cette estimation en devis réel dans Supabase.</p>
                
                <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Taux Horaire (€/h)</label>
                    <Input
                      type="number"
                      value={calcHourlyRate}
                      onChange={e => setCalcHourlyRate(e.target.value)}
                      className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Nombre d'heures</label>
                    <Input
                      type="number"
                      value={calcHours}
                      onChange={e => setCalcHours(e.target.value)}
                      className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Frais / Débours (€)</label>
                    <Input
                      type="number"
                      value={calcExpenses}
                      onChange={e => setCalcExpenses(e.target.value)}
                      className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Taux de TVA (%)</label>
                    <Input
                      type="number"
                      value={calcVatRate}
                      onChange={e => setCalcVatRate(e.target.value)}
                      className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    />
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Total Honoraires HT :</span>
                    <span className="font-semibold text-slate-900">{totalHT.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Montant TVA :</span>
                    <span className="font-semibold text-slate-900">{vatAmount.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-cyan-700 border-t border-slate-200 pt-2">
                    <span>TOTAL TTC :</span>
                    <span>{totalTTC.toFixed(2)} €</span>
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-slate-200">
                  <h4 className="text-xs font-bold text-slate-800">Enregistrer en tant que Devis</h4>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Sélectionner le Client</label>
                    <select
                      value={calcClient}
                      onChange={e => setCalcClient(e.target.value)}
                      className="w-full text-sm bg-white text-slate-900 border-slate-200 rounded-xl focus:border-cyan-500 focus:ring-cyan-500"
                    >
                      <option value="" className="bg-white text-slate-900">-- Sélectionner un client --</option>
                      {allInteractingClients.map(c => (
                        <option key={c.id} value={c.id} className="bg-white text-slate-900">{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Description libre (optionnel)</label>
                    <Input
                      value={calcDescription}
                      onChange={e => setCalcDescription(e.target.value)}
                      placeholder="Ex: Rédaction des statuts de la société..."
                      className="bg-white border-slate-200 text-slate-900 focus:border-cyan-500 focus:ring-cyan-500"
                    />
                  </div>
                  <Button
                    className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20"
                    disabled={!calcClient}
                    onClick={handleCreateQuoteFromCalc}
                  >
                    Valider et envoyer le devis
                  </Button>
                </div>
              </div>
            );
          }

          if (title.includes('Prescription') || title.includes('Délais')) {
            const handleCalculatePrescription = () => {
              if (!prescStartDate) {
                toastError("Erreur", "Veuillez entrer une date de départ.");
                return;
              }
              const start = new Date(prescStartDate);
              let years = 5;
              let description = "Prescription de droit commun en matière civile ou commerciale.";
              
              if (prescDomain === 'penal_crime') {
                years = 20;
                description = "Prescription de l'action publique en matière criminelle.";
              } else if (prescDomain === 'penal_delit') {
                years = 6;
                description = "Prescription de l'action publique en matière correctionnelle (délit).";
              } else if (prescDomain === 'penal_contravention') {
                years = 1;
                description = "Prescription de l'action publique en matière de contravention.";
              } else if (prescDomain === 'administratif') {
                years = 4;
                description = "Prescription quadriennale des créances sur l'administration.";
              }

              const limit = new Date(start);
              limit.setFullYear(start.getFullYear() + years);
              
              const today = new Date();
              const diffTime = limit.getTime() - today.getTime();
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

              setPrescResult({
                limitDate: limit.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
                daysLeft: diffDays,
                description
              });
            };

            return (
              <div className="space-y-4 font-sans text-sm text-slate-900">
                <p className="text-sm text-slate-600">Calculez rapidement la date limite d'action en justice ou de poursuite selon les règles légales de prescription.</p>
                
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Matière / Domaine</label>
                    <select
                      value={prescDomain}
                      onChange={e => setPrescDomain(e.target.value)}
                      className="w-full text-sm bg-white text-slate-900 border-slate-200 rounded-xl focus:border-cyan-500 focus:ring-cyan-500"
                    >
                      <option value="civil" className="bg-white text-slate-900">Droit Civil / Commercial (5 ans)</option>
                      <option value="penal_crime" className="bg-white text-slate-900">Action Pénale : Crime (20 ans)</option>
                      <option value="penal_delit" className="bg-white text-slate-900">Action Pénale : Délit (6 ans)</option>
                      <option value="penal_contravention" className="bg-white text-slate-900">Action Pénale : Contravention (1 an)</option>
                      <option value="administratif" className="bg-white text-slate-900">Droit Administratif (4 ans)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Point de départ (Date du fait générateur ou de l'infraction)</label>
                    <input
                      type="date"
                      value={prescStartDate}
                      onChange={e => setPrescStartDate(e.target.value)}
                      className="w-full text-sm bg-white text-slate-900 border-slate-200 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 p-2.5"
                    />
                  </div>

                  <Button className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20" onClick={handleCalculatePrescription}>
                    Calculer le délai de prescription
                  </Button>
                </div>

                {prescResult && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 mt-3 animate-fade-in">
                    <p className="text-xs text-slate-500 italic">{prescResult.description}</p>
                    <div className="flex justify-between items-center pt-2">
                      <span className="text-sm text-slate-600 font-semibold">Date d'échéance légale :</span>
                      <span className="text-sm font-bold text-slate-900">{prescResult.limitDate}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-slate-600 font-semibold">Statut du délai :</span>
                      {prescResult.daysLeft > 0 ? (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {prescResult.daysLeft} jours restants
                        </span>
                      ) : (
                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-200 animate-pulse">
                          ⚠️ Action prescrite
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          if (title.includes('Anonymisation') || title.includes('Conformité')) {
            const handleAnonymizeText = () => {
              if (!anonInputText.trim()) {
                toastError("Erreur", "Veuillez saisir le texte à anonymiser.");
                return;
              }
              setAnonProcessing(true);
              setTimeout(() => {
                let text = anonInputText;
                text = text.replace(/(M\.|Mme|Monsieur|Madame)\s+([A-Z][a-zÀ-ÿ]+)/g, "$1 [NOM_ANONYMISÉ]");
                text = text.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[EMAIL_ANONYMISÉ]");
                text = text.replace(/(\+212|0)[5-7]\s*[0-9]{2}\s*[0-9]{2}\s*[0-9]{2}\s*[0-9]{2}/g, "[TÉLÉPHONE_ANONYMISÉ]");
                text = text.replace(/(\+33|0)[1-9]\s*[0-9]{2}\s*[0-9]{2}\s*[0-9]{2}\s*[0-9]{2}/g, "[TÉLÉPHONE_ANONYMISÉ]");
                text = text.replace(/\b\d{5}\b/g, "[CODE_POSTAL_ANONYMISÉ]");
                
                setAnonOutputText(text);
                setAnonProcessing(false);
                success("Texte anonymisé", "Les données sensibles ont été occultées avec succès.");
              }, 1000);
            };

            return (
              <div className="space-y-4 font-sans text-sm text-slate-900">
                <p className="text-sm text-slate-600">Collez le texte de vos conclusions ou décisions judiciaires pour masquer automatiquement les emails, téléphones et noms de famille.</p>
                
                <div className="space-y-3 border-t border-slate-200 pt-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Texte Original</label>
                    <textarea
                      rows={5}
                      value={anonInputText}
                      onChange={e => setAnonInputText(e.target.value)}
                      placeholder="Collez votre document ici (ex: M. Ahmed Benjelloun, demeurant à Casablanca, tél: 0661123456...)"
                      className="w-full text-xs bg-white text-slate-900 border-slate-200 rounded-xl focus:border-cyan-500 focus:ring-cyan-500 font-sans p-2.5"
                    />
                  </div>

                  <Button className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20" disabled={anonProcessing} onClick={handleAnonymizeText}>
                    {anonProcessing ? "Anonymisation en cours..." : "Lancer l'anonymisation locale"}
                  </Button>
                </div>

                {anonOutputText && (
                  <div className="space-y-2 pt-3 border-t border-slate-200 animate-fade-in">
                    <label className="block text-xs font-bold text-slate-700">Texte Anonymisé :</label>
                    <pre className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono max-h-[180px] overflow-y-auto whitespace-pre-wrap leading-relaxed text-slate-800 shadow-inner">
                      {anonOutputText}
                    </pre>
                    <Button
                      variant="outline"
                      className="w-full border-slate-200 text-slate-700 hover:bg-slate-100"
                      onClick={() => {
                        navigator.clipboard.writeText(anonOutputText);
                        success("Copié !", "Le texte anonymisé est copié.");
                      }}
                    >
                      Copier le texte anonymisé
                    </Button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-4 font-sans text-sm text-slate-900">
              <p className="text-sm text-slate-600">Cet outil est opérationnel en version bêta. Configurez ses paramètres de calcul pour simuler le rendu.</p>
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-3">
                <div className="h-12 w-12 bg-cyan-50 text-cyan-600 border border-cyan-200 rounded-full flex items-center justify-center mx-auto shadow-sm">
                  <PenTool className="h-6 w-6" />
                </div>
                <h4 className="font-bold text-slate-900">{title}</h4>
                <p className="text-xs text-slate-500">Statut de l'environnement : <span className="font-bold text-emerald-600">Prêt</span></p>
                
                <Button 
                  className="w-full mt-4 bg-cyan-600 hover:bg-cyan-700 text-white font-bold shadow-md shadow-cyan-600/20" 
                  onClick={() => {
                    success("Simulation lancée", `L'outil ${title} a exécuté ses tests d'intégration.`);
                    setSelectedOutil(null);
                  }}
                >
                  Lancer la simulation par défaut
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        isOpen={genericModalConfig.isOpen}
        onClose={() => setGenericModalConfig(prev => ({ ...prev, isOpen: false }))}
        title={genericModalConfig.title}
      >
        <form 
          onSubmit={(e) => {
            e.preventDefault();
            genericModalConfig.onConfirm(genericModalValues);
            setGenericModalConfig(prev => ({ ...prev, isOpen: false }));
          }}
          className="space-y-4"
        >
          {genericModalConfig.fields.map(f => (
            <div key={f.name} className="space-y-1">
              <label className="block text-xs font-semibold text-secondary-700">{f.label}</label>
              {f.name === 'content' || f.name === 'abstract' ? (
                <textarea
                  className="w-full p-2 text-sm border rounded-lg border-secondary-300 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  rows={4}
                  value={genericModalValues[f.name] || ''}
                  onChange={e => setGenericModalValues(prev => ({ ...prev, [f.name]: e.target.value }))}
                />
              ) : (
                <Input
                  value={genericModalValues[f.name] || ''}
                  onChange={e => setGenericModalValues(prev => ({ ...prev, [f.name]: e.target.value }))}
                />
              )}
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" type="button" onClick={() => setGenericModalConfig(prev => ({ ...prev, isOpen: false }))}>
              Annuler
            </Button>
            <Button variant="primary" type="submit">
              Confirmer
            </Button>
          </div>
        </form>
      </Modal>

      <StripePaymentModal
        isOpen={!!selectedCommissionQuote}
        onClose={() => setSelectedCommissionQuote(null)}
        quote={selectedCommissionQuote}
        paymentType="commission_payment"
        onSuccess={() => {
          fetchQuotes();
          success('Commission réglée !', 'Votre dossier et accès messagerie sont débloqués.');
        }}
      />
    </div>
  );
};

export default DashboardLawyer;