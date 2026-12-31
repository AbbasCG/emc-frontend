import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router'
import LegacyWorkspaceRedirect from '@/components/routing/LegacyWorkspaceRedirect'
import { lazy, Suspense, useEffect } from 'react'
import ScrollToTop from './components/ScrollToTop'
import AnalyticsListener from './components/AnalyticsListener'
import AssessmentSparkWidget from './components/public/AssessmentSparkWidget'
import ErrorBoundary from './components/ErrorBoundary'
import SectionErrorBoundary from './components/errors/SectionErrorBoundary'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import { PASSWORD_CHANGE_PATH } from './lib/passwordChangeGate'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { PageAccessProvider } from './contexts/PageAccessContext'
import { ScheduleClockProvider } from './hooks/useScheduleNow'
import DashboardAccessGuard from './components/DashboardAccessGuard'
import EnglishInstituteGuard from './components/EnglishInstituteGuard'
import AppToaster from './components/feedback/AppToaster'
import RouteFallback from './components/RouteFallback'
import { CookieConsentProvider } from './contexts/CookieConsentContext'
import CookieBanner from './components/legal/CookieBanner'
import CookiePreferencesModal from './components/legal/CookiePreferencesModal'
import PwaInstallBanner from './components/pwa/PwaInstallBanner'
import { ALL_LEGAL_DOCUMENTS } from './data/legal'
import { getDashboardPathByRole } from './utils/dashboardAccess'

// ── Eager: tiny, critical-path public pages ──────────────────────────────────
import Home from './pages/Home'
import Login from './pages/Login'
import ForgotPassword from './pages/ForgotPassword'
import ResetPassword from './pages/ResetPassword'
import VerifyEmail from './pages/VerifyEmail'
import NotFound from './pages/NotFound'
import { learningPathPublicPath } from '@/utils/programLinks'

// ── Lazy: public pages (rarely above-the-fold on first load) ─────────────────
const About              = lazy(() => import('./pages/About'))
const Contact            = lazy(() => import('./pages/Contact'))
const CourseDetails      = lazy(() => import('./pages/CourseDetails'))
const Courses            = lazy(() => import('./pages/Courses'))
const FakePayment        = lazy(() => import('./pages/FakePayment'))
const Departments        = lazy(() => import('./pages/Departments'))
const InstructorDetail   = lazy(() => import('./pages/InstructorDetail'))
const Instructors        = lazy(() => import('./pages/Instructors'))
const Impact             = lazy(() => import('./pages/Impact'))
const Partnerships       = lazy(() => import('./pages/Partnerships'))
const Learn              = lazy(() => import('./pages/Learn'))
const LearningPaths      = lazy(() => import('./pages/LearningPaths'))
const LearningPathDetail = lazy(() => import('./pages/LearningPathDetail'))
const Workshops          = lazy(() => import('./pages/Workshops'))
const WorkshopDetails    = lazy(() => import('./pages/WorkshopDetails'))
const Platform           = lazy(() => import('./pages/Platform'))
const Programs           = lazy(() => import('./pages/Programs'))
const Register           = lazy(() => import('./pages/Register'))
const AmbassadorInvitation = lazy(() => import('./pages/AmbassadorInvitation'))
const InstructorInvitation = lazy(() => import('./pages/InstructorInvitation'))
const ProgramSharePage = lazy(() => import('./pages/public/ProgramSharePage'))
const ProgramEvaluationPage = lazy(() => import('./pages/public/ProgramEvaluationPage'))
const ChangePasswordRequired = lazy(() => import('./pages/ChangePasswordRequired'))
const Signup             = lazy(() => import('./pages/Signup'))
const SubmitWorkshop     = lazy(() => import('./pages/SubmitWorkshop'))
const Team               = lazy(() => import('./pages/Team'))
const VolunteerApply     = lazy(() => import('./pages/VolunteerApply'))
const HrOpportunitiesPage = lazy(() => import('./pages/hr/HrOpportunitiesPage'))
const VolunteerOpportunities = lazy(() => import('./pages/VolunteerOpportunities'))
const VolunteerOpportunityDetails = lazy(() => import('./pages/VolunteerOpportunityDetails'))
const ThankYou           = lazy(() => import('./pages/ThankYou'))
const Tracks             = lazy(() => import('./pages/Tracks'))
const Volunteer          = lazy(() => import('./pages/Volunteer'))
const AmbassadorProgram           = lazy(() => import('./pages/AmbassadorProgram'))
const AmbassadorApply             = lazy(() => import('./pages/AmbassadorApply'))
const AmbassadorApplicationSuccess = lazy(() => import('./pages/AmbassadorApplicationSuccess'))
const ExpertApply                 = lazy(() => import('./pages/ExpertApply'))
const ExpertApplicationSuccess    = lazy(() => import('./pages/ExpertApplicationSuccess'))
const TrainerApply                = lazy(() => import('./pages/TrainerApply'))
const LegalPage          = lazy(() => import('./pages/legal/LegalPage'))
const Checkout           = lazy(() => import('./pages/Checkout'))
const Verify             = lazy(() => import('./pages/Verify'))
const Fellowship         = lazy(() => import('./pages/Fellowship'))
const Business           = lazy(() => import('./pages/Business'))

// ── Lazy: dashboard layout (code-split entry point) ──────────────────────────
const DashboardLayout = lazy(() => import('./layouts/DashboardLayout'))

// ── Lazy: dashboard pages — student ──────────────────────────────────────────
const Dashboard                  = lazy(() => import('./pages/Dashboard'))
const StudentMyCoursesPage       = lazy(() => import('./pages/lms/student/StudentMyCoursesPage'))
const StudentCourseLearnPage     = lazy(() => import('./pages/lms/student/StudentCourseLearnPage'))
const StudentRegistrationsListPage = lazy(() => import('./pages/lms/student/StudentRegistrationsListPage'))
const StudentClassAnnouncementsPage = lazy(() => import('./pages/lms/student/StudentClassAnnouncementsPage'))
const StudentAvailableCoursesPage  = lazy(() => import('./pages/lms/student/StudentAvailableCoursesPage'))
const StudentSessionsPage        = lazy(() => import('./pages/lms/student/StudentSessionsPage'))
const StudentMaterialsPage       = lazy(() => import('./pages/lms/student/StudentMaterialsPage'))
const StudentAssignmentsPage     = lazy(() => import('./pages/lms/student/StudentAssignmentsPage'))
const StudentAttendancePage      = lazy(() => import('./pages/lms/student/StudentAttendancePage'))
const StudentProgressPage        = lazy(() => import('./pages/lms/student/StudentProgressPage'))
const PlacementTestPage          = lazy(() => import('./pages/lms/student/PlacementTestPage'))
const PlacementResultPage        = lazy(() => import('./pages/lms/student/PlacementResultPage'))
const OralBookingPage            = lazy(() => import('./pages/lms/student/OralBookingPage'))
const StudentExamsPage           = lazy(() => import('./pages/lms/student/StudentExamsPage'))
const StudentLearningPathsPage   = lazy(() => import('./pages/lms/student/StudentLearningPathsPage'))
const StudentLearningPathDetailPage = lazy(() => import('./pages/lms/student/StudentLearningPathDetailPage'))

// ── Lazy: dashboard pages — instructor / teacher ──────────────────────────────
const TeacherDashboard           = lazy(() => import('./pages/TeacherDashboard'))
const InstructorAssignedCoursesPage  = lazy(() => import('./pages/lms/instructor/InstructorAssignedCoursesPage'))
const InstructorSessionsPage     = lazy(() => import('./pages/lms/instructor/InstructorSessionsPage'))
const InstructorAttendancePage   = lazy(() => import('./pages/lms/instructor/InstructorAttendancePage'))
const InstructorProgramAttendancePage = lazy(() => import('./pages/lms/instructor/InstructorProgramAttendancePage'))
const InstructorAttendanceDashboardPage = lazy(() => import('./pages/lms/instructor/InstructorAttendanceDashboardPage'))
const InstructorAttendanceReportsPage = lazy(() => import('./pages/lms/instructor/InstructorAttendanceReportsPage'))
const InstructorSubmissionsPage  = lazy(() => import('./pages/lms/instructor/InstructorSubmissionsPage'))
const InstructorAssignmentDashboardPage = lazy(() => import('./pages/lms/instructor/InstructorAssignmentDashboardPage'))
const InstructorMissingSubmissionsPage  = lazy(() => import('./pages/lms/instructor/InstructorMissingSubmissionsPage'))
const InstructorPlacementStudentsPage = lazy(() => import('./pages/lms/instructor/InstructorPlacementStudentsPage'))
const InstructorOralAssessmentsPage   = lazy(() => import('./pages/lms/instructor/InstructorOralAssessmentsPage'))
const InstructorAvailabilityPage      = lazy(() => import('./pages/lms/instructor/InstructorAvailabilityPage'))
const InstructorAllStudentsPage       = lazy(() => import('./pages/lms/instructor/InstructorAllStudentsPage'))
const InstructorCourseStudentsPage    = lazy(() => import('./pages/lms/instructor/InstructorCourseStudentsPage'))
const InstructorQuizzesPage           = lazy(() => import('./pages/lms/instructor/InstructorQuizzesPage'))
const InstructorQuizzesHubPage        = lazy(() => import('./pages/lms/instructor/InstructorQuizzesHubPage'))
const InstructorPlacementTestsPage    = lazy(() => import('./pages/lms/instructor/InstructorPlacementTestsPage'))
const InstructorClassesPage           = lazy(() => import('./pages/lms/instructor/InstructorClassesPage'))
const InstructorClassWorkspacePage    = lazy(() => import('./pages/lms/instructor/InstructorClassWorkspacePage'))
const InstructorCalendarPage          = lazy(() => import('./pages/lms/instructor/InstructorCalendarPage'))
const InstructorSessionDetailPage     = lazy(() => import('./pages/lms/instructor/InstructorSessionDetailPage'))
const StudentCalendarPage             = lazy(() => import('./pages/lms/student/StudentCalendarPage'))
const StudentSessionDetailPage        = lazy(() => import('./pages/lms/student/StudentSessionDetailPage'))

// ── Lazy: Certificate Management (LMS-style) ─────────────────────────────────
const AdminCertificatesLmsPage         = lazy(() => import('./pages/lms/admin/AdminCertificatesPage'))
const AdminCertificateIssuePage        = lazy(() => import('./pages/lms/admin/AdminCertificateIssuePage'))
const AdminCertificateTemplatesPage    = lazy(() => import('./pages/lms/admin/AdminCertificateTemplatesPage'))
const AdminCertificateBatchesPage      = lazy(() => import('./pages/lms/admin/AdminCertificateBatchesPage'))
const AdminCertificateDetailPage       = lazy(() => import('./pages/lms/admin/AdminCertificateDetailPage'))
const AdminCertificateDesignerPage     = lazy(() => import('./pages/lms/admin/AdminCertificateDesignerPage'))
const AdminCertificateAnalyticsPage    = lazy(() => import('./pages/lms/admin/AdminCertificateAnalyticsPage'))
const StudentCertificatesLmsPage    = lazy(() => import('./pages/lms/student/StudentCertificatesPage'))
const PaymentSuccessPage            = lazy(() => import('./pages/student/PaymentSuccessPage'))
const StudentOrdersPage             = lazy(() => import('./pages/student/StudentOrdersPage'))
const FinanceOrdersPage             = lazy(() => import('./pages/intelligence/admin/FinanceOrdersPage'))
const FinanceInvoicesPage           = lazy(() => import('./pages/intelligence/admin/FinanceInvoicesPage'))
const FinanceFinancialRequestsPage  = lazy(() => import('./pages/finance/FinanceFinancialRequestsPage'))
const FinanceAccountsPage           = lazy(() => import('./pages/finance/FinanceAccountsPage'))
const FinanceManualPaymentsPage     = lazy(() => import('./pages/finance/FinanceManualPaymentsPage'))
const FinancePaymentReconciliationsPage = lazy(() => import('./pages/finance/FinancePaymentReconciliationsPage'))
const ProgramApprovalsPage          = lazy(() => import('./pages/finance/ProgramApprovalsPage'))
const DepartmentFinancialRequestsPage = lazy(() => import('./pages/department/DepartmentFinancialRequestsPage'))
const DepartmentPermissionTreePage = lazy(() => import('./pages/department/DepartmentPermissionTree'))
const DepartmentStructurePage = lazy(() => import('./pages/department/DepartmentStructurePage'))
const ExecutiveFinancialRequestsPage  = lazy(() => import('./pages/executive/ExecutiveFinancialRequestsPage'))
const SuperAdminFinancialRequestsPage = lazy(() => import('./pages/super-admin/SuperAdminFinancialRequestsPage'))

// ── Lazy: dashboard pages — admin LMS ────────────────────────────────────────
const AdminDashboard             = lazy(() => import('./pages/AdminDashboard'))
const AdminLmsSessionsPage       = lazy(() => import('./pages/lms/admin/AdminLmsSessionsPage'))
const AdminLmsAttendancePage     = lazy(() => import('./pages/lms/admin/AdminLmsAttendancePage'))
const AdminLmsAssignmentsPage    = lazy(() => import('./pages/lms/admin/AdminLmsAssignmentsPage'))
const AdminLmsMaterialsPage      = lazy(() => import('./pages/lms/admin/AdminLmsMaterialsPage'))
const AdminLmsEvaluationsPage    = lazy(() => import('./pages/lms/admin/AdminLmsEvaluationsPage'))
const AdminLmsProgressPage       = lazy(() => import('./pages/lms/admin/AdminLmsProgressPage'))
const CourseContentManagerPage   = lazy(() => import('./pages/lms/admin/CourseContentManagerPage'))

// ── Lazy: advanced LMS (lessons, quizzes, modules) ───────────────────────────
const CourseModulesPage   = lazy(() => import('./pages/platform/CourseModulesPage'))
const LessonPlayerPage    = lazy(() => import('./pages/platform/LessonPlayerPage'))
const QuizTakePage        = lazy(() => import('./pages/platform/QuizTakePage'))
const StudentLearningHubPage = lazy(() => import('./pages/platform/StudentLearningHubPage'))

// ── Lazy: dashboard pages — operations ───────────────────────────────────────
const OperationsDashboardPage       = lazy(() => import('./pages/operations/admin/OperationsDashboardPage'))
const OpsDepartmentsPage            = lazy(() => import('./pages/operations/admin/OpsDepartmentsPage'))
const OpsDepartmentDetailPage       = lazy(() => import('./pages/operations/admin/OpsDepartmentDetailPage'))
const OpsTasksListPage              = lazy(() => import('./pages/operations/admin/OpsTasksListPage'))
const OpsTasksKanbanPage            = lazy(() => import('./pages/operations/admin/OpsTasksKanbanPage'))
const OpsTasksMyPage                = lazy(() => import('./pages/operations/admin/OpsTasksMyPage'))
const OpsTasksOverduePage           = lazy(() => import('./pages/operations/admin/OpsTasksOverduePage'))
const OpsMeetingsPage               = lazy(() => import('./pages/operations/admin/OpsMeetingsPage'))
const OpsMeetingDetailPage          = lazy(() => import('./pages/operations/admin/OpsMeetingDetailPage'))
const OpsConsultantApplicationsPage = lazy(() => import('./pages/operations/admin/OpsConsultantApplicationsPage'))
const VisitorAnalyticsPage          = lazy(() => import('./pages/operations/admin/VisitorAnalyticsPage'))
const CatalogImportPage             = lazy(() => import('./pages/operations/admin/CatalogImportPage'))
const OperationsBoardPage           = lazy(() => import('./pages/operations/OperationsBoardPage'))
const MeetingReportsPage            = lazy(() => import('./pages/operations/MeetingReportsPage'))
const WeeklyReportsPage             = lazy(() => import('./pages/operations/WeeklyReportsPage'))
const ImpactPointsPage              = lazy(() => import('./pages/operations/ImpactPointsPage'))
const ConsultantApply               = lazy(() => import('./pages/ConsultantApply'))
const AiLevelAssessment             = lazy(() => import('./pages/AiLevelAssessment'))
const TrackLandingPage              = lazy(() => import('./pages/TrackLandingPage'))
const MeetingLoungePage             = lazy(() => import('./pages/department/MeetingLoungePage'))
const OpsFormsPage                  = lazy(() => import('./pages/operations/admin/OpsFormsPage'))
const OpsFormCreatePage             = lazy(() => import('./pages/operations/admin/OpsFormCreatePage'))
const OpsFormTemplatesPage          = lazy(() => import('./pages/operations/admin/OpsFormTemplatesPage'))
const OpsFormsAnalyticsPage         = lazy(() => import('./pages/operations/admin/OpsFormsAnalyticsPage'))
const OpsFormDetailPage             = lazy(() => import('./pages/operations/admin/OpsFormDetailPage'))
const OpsVolunteersPage             = lazy(() => import('./pages/operations/admin/OpsVolunteersPage'))
const AcceptedVolunteersPage        = lazy(() => import('./pages/admin/AcceptedVolunteersPage'))
const OpsVolunteerDetailPage        = lazy(() => import('./pages/operations/admin/OpsVolunteerDetailPage'))
const OpsPartnersPage               = lazy(() => import('./pages/operations/admin/OpsPartnersPage'))
const OpsPartnershipRequestsPage    = lazy(() => import('./pages/operations/admin/OpsPartnershipRequestsPage'))
const OpsSupportTicketsPage         = lazy(() => import('./pages/operations/admin/OpsSupportTicketsPage'))
const OpsSupportTicketDetailPage    = lazy(() => import('./pages/operations/admin/OpsSupportTicketDetailPage'))
const SupportPage                   = lazy(() => import('./pages/operations/public/SupportPage'))
const PublicFormPage                = lazy(() => import('./pages/operations/public/PublicFormPage'))
const PartnershipApplyPage          = lazy(() => import('./pages/operations/public/PartnershipApplyPage'))

// ── Lazy: dashboard pages — intelligence / finance / quality ─────────────────
const FinanceDashboardPage    = lazy(() => import('./pages/intelligence/admin/FinanceDashboardPage'))
const FinancePaymentsPage     = lazy(() => import('./pages/intelligence/admin/FinancePaymentsPage'))
const FinanceTransactionsPage = lazy(() => import('./pages/intelligence/admin/FinanceTransactionsPage'))
const ChartOfAccountsPage     = lazy(() => import('./pages/finance/ChartOfAccountsPage'))
const ExpenseManagementPage   = lazy(() => import('./pages/finance/ExpenseManagementPage'))
const RevenueManagementPage   = lazy(() => import('./pages/finance/RevenueManagementPage'))
const CouponsAdminPage        = lazy(() => import('./pages/intelligence/admin/CouponsAdminPage'))
const ScholarshipsAdminPage   = lazy(() => import('./pages/intelligence/admin/ScholarshipsAdminPage'))
const QualityAdminPage        = lazy(() => import('./pages/intelligence/admin/QualityAdminPage'))

// ── Lazy: Quality Management System pages ────────────────────────────────────
const QualityDashboardPage         = lazy(() => import('./pages/quality/QualityDashboardPage'))
const QualityReviewsPage           = lazy(() => import('./pages/quality/QualityReviewsPage'))
const QualityIncidentsPage         = lazy(() => import('./pages/quality/QualityIncidentsPage'))
const QualityAuditLogsPage         = lazy(() => import('./pages/quality/QualityAuditLogsPage'))
const QualityCorrectiveActionsPage = lazy(() => import('./pages/quality/QualityCorrectiveActionsPage'))
const QualityTeamPage              = lazy(() => import('./pages/quality/QualityTeamPage'))
const QualityReportsPage           = lazy(() => import('./pages/quality/QualityReportsPage'))
const QualityCompliancePage        = lazy(() => import('./pages/quality/QualityCompliancePage'))
const QualityGovernancePage        = lazy(() => import('./pages/quality/QualityGovernancePage'))
const QualityChecklistsPage        = lazy(() => import('./pages/quality/QualityChecklistsPage'))
const KpiAdminPage            = lazy(() => import('./pages/intelligence/admin/KpiAdminPage'))
const ReportsAdminPage        = lazy(() => import('./pages/intelligence/admin/ReportsAdminPage'))
const AdminRegistrationsPage  = lazy(() => import('./pages/admin/AdminRegistrationsPage'))
const CertificateVerifyPage   = lazy(() => import('./pages/intelligence/public/CertificateVerifyPage'))

// ── Lazy: dashboard pages — platform / knowledge / AI ────────────────────────
const KnowledgeHubPage              = lazy(() => import('./pages/platform/KnowledgeHubPage'))
const KnowledgeArticlePublicPage    = lazy(() => import('./pages/platform/KnowledgeArticlePublicPage'))
const NotificationsCenterPage       = lazy(() => import('./pages/platform/NotificationsCenterPage'))
const DocumentsPage                 = lazy(() => import('./pages/platform/DocumentsPage'))
const AiWorkspacePage               = lazy(() => import('./pages/platform/AiWorkspacePage'))
const AdminKnowledgeHubPage         = lazy(() => import('./pages/platform/admin/AdminKnowledgeHubPage'))
const AdminKnowledgeCategoriesPage  = lazy(() => import('./pages/platform/admin/AdminKnowledgeCategoriesPage'))
const AdminKnowledgeArticleCreatePage = lazy(() => import('./pages/platform/admin/AdminKnowledgeArticleCreatePage'))
const AdminKnowledgeArticleEditPage   = lazy(() => import('./pages/platform/admin/AdminKnowledgeArticleEditPage'))
const AdminLessonsPage   = lazy(() => import('./pages/platform/admin/AdminLmsStructurePages').then(m => ({ default: m.AdminLessonsPage })))
const AdminModulesPage   = lazy(() => import('./pages/platform/admin/AdminLmsStructurePages').then(m => ({ default: m.AdminModulesPage })))
const AdminQuizzesPage   = lazy(() => import('./pages/platform/admin/AdminLmsStructurePages').then(m => ({ default: m.AdminQuizzesPage })))
const AdminAutomationsPage      = lazy(() => import('./pages/platform/admin/AdminAutomationsPage'))
const AdminAutomationRunsPage   = lazy(() => import('./pages/platform/admin/AdminAutomationRunsPage'))
const AdminDocumentsPage        = lazy(() => import('./pages/platform/admin/AdminDocumentsPage'))
const AdminAuditLogsPage        = lazy(() => import('./pages/platform/admin/AdminAuditLogsPage'))
const PlatformScaleDashboardPage = lazy(() => import('./pages/platform/admin/PlatformScaleDashboardPage'))
const AdminIntegrationsPage     = lazy(() => import('./pages/platform/admin/AdminIntegrationsPage'))
const WhatsAppIntegrationPage   = lazy(() => import('./pages/platform/admin/integrations/WhatsAppIntegrationPage'))
const EmailIntegrationPage      = lazy(() => import('./pages/platform/admin/integrations/EmailIntegrationPage'))
const AdminWebhooksPage         = lazy(() => import('./pages/platform/admin/AdminWebhooksPage'))
const AdminWebhookDetailPage    = lazy(() => import('./pages/platform/admin/AdminWebhookDetailPage'))
const AdminApiTokensPage        = lazy(() => import('./pages/platform/admin/developer/AdminApiTokensPage'))
const AdminMobileReadinessPage  = lazy(() => import('./pages/platform/admin/AdminMobileReadinessPage'))
const AdminAiCommandCenterPage  = lazy(() => import('./pages/platform/admin/ai/AdminAiCommandCenterPage'))
const AdminExpertApplicationsPage = lazy(() => import('./pages/platform/admin/ai/AdminExpertApplicationsPage'))
const AdminTrainerApplicationsPage = lazy(() => import('./pages/platform/admin/trainers/AdminTrainerApplicationsPage'))
const AdminAiAutomationsPage    = lazy(() => import('./pages/platform/admin/ai/AdminAiAutomationsPage'))
const AdminAiInsightsPage       = lazy(() => import('./pages/platform/admin/ai/AdminAiInsightsPage'))
const AdminAiUsagePage          = lazy(() => import('./pages/platform/admin/ai/AdminAiUsagePage'))
const PartnerDashboardPage      = lazy(() => import('./pages/platform/partner/PartnerDashboardPage'))
const PartnerProgramsPage       = lazy(() => import('./pages/platform/partner/PartnerProgramsPage'))
const PartnerReportsPage        = lazy(() => import('./pages/platform/partner/PartnerReportsPage'))
const PartnerDocumentsPage      = lazy(() => import('./pages/platform/partner/PartnerDocumentsPage'))

// ── Lazy: dashboard pages — tech admin ───────────────────────────────────────
const TechAdminDashboardPage = lazy(() => import('./pages/tech-admin/TechAdminDashboardPage'))
const TechDepartmentDashboardsPage = lazy(() => import('./pages/tech-admin/TechDepartmentDashboardsPage'))
const ExecutiveCommandCenterPage = lazy(() => import('./pages/executive/ExecutiveCommandCenterPage'))

// ── Lazy: EMC Unified Tickets System ─────────────────────────────────────────
const TicketSubmitPage = lazy(() => import('./components/tickets/TicketSubmitPage'))
const TicketDetailPage = lazy(() => import('./components/tickets/TicketDetailPage'))
const TicketTechAdminDashboardPage = lazy(() => import('./components/tickets/TechAdminDashboardPage'))
const AssigneeWorkspacePage = lazy(() => import('./components/tickets/AssigneeWorkspacePage'))
const DepartmentUnitsPage = lazy(() => import('./pages/admin/DepartmentUnitsPage'))
const TeamMembersPage = lazy(() => import('./pages/admin/TeamMembersPage'))

// ── Lazy: dashboard pages — manager role home pages ──────────────────────────
const ProgramsManagerDashboardPage   = lazy(() => import('./pages/manager-dashboards/ProgramsManagerDashboardPage'))
const OperationsManagerDashboardPage = lazy(() => import('./pages/manager-dashboards/OperationsManagerDashboardPage'))
const PartnershipsManagerDashboardPage = lazy(() => import('./pages/manager-dashboards/PartnershipsManagerDashboardPage'))
const CommunityManagerDashboardPage  = lazy(() => import('./pages/manager-dashboards/CommunityManagerDashboardPage'))
const SectionLeadDashboardPage       = lazy(() => import('./pages/manager-dashboards/SectionLeadDashboardPage'))
const AiDepartmentDashboardPage      = lazy(() => import('./pages/manager-dashboards/AiDepartmentDashboardPage'))
const DepartmentWorkspacePage        = lazy(() => import('./pages/manager-dashboards/DepartmentWorkspacePage'))

// ── Lazy: dashboard pages — HR ───────────────────────────────────────────────
const HrDashboardPage   = lazy(() => import('./pages/hr/HrDashboardPage'))
const HrTeamPage        = lazy(() => import('./pages/hr/HrTeamPage'))
const HrInstructorsPage = lazy(() => import('./pages/hr/HrInstructorsPage'))
const HrDepartmentsPage = lazy(() => import('./pages/hr/HrDepartmentsPage'))
const HrOnboardingPage  = lazy(() => import('./pages/hr/HrOnboardingPage'))
const HrTasksPage       = lazy(() => import('./pages/hr/HrTasksPage'))
const HrDocumentsPage   = lazy(() => import('./pages/hr/HrDocumentsPage'))
const HrMyRequestsPage       = lazy(() => import('./pages/hr/HrMyRequestsPage'))
const HrIncomingRequestsPage = lazy(() => import('./pages/hr/HrIncomingRequestsPage'))
const HrVolunteerPointsApprovalPage = lazy(() => import('./pages/hr/HrVolunteerPointsApprovalPage'))

// ── Lazy: workshop request workflow ──────────────────────────────────────────
const WorkshopRequestsPage        = lazy(() => import('./pages/WorkshopRequestsPage'))
const WorkshopRequestDetailPage   = lazy(() => import('./pages/WorkshopRequestDetailPage'))
const WorkshopRejectionNoticesPage = lazy(() => import('./pages/WorkshopRejectionNoticesPage'))
const MarketingMaterialsPage      = lazy(() => import('./pages/marketing/MarketingMaterialsPage'))
const MarketingMaterialPreviewPage = lazy(() => import('./pages/marketing/MarketingMaterialPreviewPage'))
const MarketingPlannerPage        = lazy(() => import('./pages/marketing/MarketingPlannerPage'))
/** Where the old marketing board's addresses (/dashboard/marketing, /dashboard/admin/marketing) now land. */
const MARKETING_OVERVIEW_PATH = '/dashboard/marketing/planner/overview'
/** Where the first content notices' address (/dashboard/marketing/content?piece=…) lands: that page never existed. */
const MARKETING_PLANNER_PATH = '/dashboard/marketing/planner'
const MarketingOverviewPage       = lazy(() => import('./pages/marketing/MarketingOverviewPage'))
const MarketingResultsPage        = lazy(() => import('./pages/marketing/MarketingResultsPage'))
const MarketingPlatformOwnersPage = lazy(() => import('./pages/marketing/MarketingPlatformOwnersPage'))
const ProgramsInsightsPage        = lazy(() => import('./pages/insights/ProgramsInsightsPage'))
const QualityInsightsPage         = lazy(() => import('./pages/insights/QualityInsightsPage'))

// ── Lazy: dashboard pages — super admin ──────────────────────────────────────
const SuperAdminOverviewPage      = lazy(() => import('./pages/super-admin/SuperAdminOverviewPage'))
const ProductUpdatesPage          = lazy(() => import('./pages/super-admin/ProductUpdatesPage'))
const VolunteerRequestsPage            = lazy(() => import('./pages/super-admin/VolunteerRequestsPage'))
const AmbassadorApplicationsPage       = lazy(() => import('./pages/super-admin/AmbassadorApplicationsPage'))
const AmbassadorProfilePage            = lazy(() => import('./pages/ambassador/AmbassadorProfilePage'))
const ResourceCenterCoursesPage        = lazy(() => import('./pages/resources/ResourceCenterCoursesPage'))
const SuperAdminAuditLogsPage          = lazy(() => import('./pages/super-admin/AuditLogsPage'))
const UsersManagementPage         = lazy(() => import('./pages/super-admin/users/hub/UsersHubPage'))
const RolesPermissionsPage        = lazy(() => import('./pages/super-admin/crud/RolesPermissionsPage'))
const AccessControlCenterPage     = lazy(() => import('./pages/super-admin/AccessControlCenterPage'))
const AdminPermissionConfigTreePage = lazy(() => import('./pages/super-admin/crud/AdminPermissionConfigTree'))
const DepartmentsManagementPage   = lazy(() => import('./pages/super-admin/crud/DepartmentsManagementPage'))
const TeamManagementPage          = lazy(() => import('./pages/super-admin/crud/TeamManagementPage'))
const StudentsManagementPage      = lazy(() => import('./pages/super-admin/crud/StudentsManagementPage'))
const InstructorsManagementPage   = lazy(() => import('./pages/super-admin/crud/InstructorsManagementPage'))
const ProgramsManagementPage      = lazy(() => import('./pages/super-admin/crud/ProgramsManagementPage'))
const ProgramDetailsPage         = lazy(() => import('./pages/super-admin/crud/programs/ProgramDetailsPage'))
const WorkshopsManagementPage     = lazy(() => import('./pages/super-admin/crud/WorkshopsManagementPage'))
const RegistrationsManagementPage = lazy(() => import('./pages/super-admin/crud/RegistrationsManagementPage'))
const PartnersManagementPage         = lazy(() => import('./pages/super-admin/crud/PartnersManagementPage'))
const LearningPathsManagementPage      = lazy(() => import('./pages/super-admin/crud/LearningPathsManagementPage'))
const EmailSettingsPage                = lazy(() => import('./pages/super-admin/EmailSettingsPage'))
const AttendanceSettingsPage           = lazy(() => import('./pages/super-admin/AttendanceSettingsPage'))
const EmailLogsPage                    = lazy(() => import('./pages/super-admin/EmailLogsPage'))
const InstructorLearningPathsPage      = lazy(() => import('./pages/lms/instructor/InstructorLearningPathsPage'))
const InstructorLearningPathDetailPage = lazy(() => import('./pages/lms/instructor/InstructorLearningPathDetailPage'))

// ── Lazy: internal members page ──────────────────────────────────────────────
const MembersPage = lazy(() => import('./pages/dashboard/MembersPage'))

// ── Lazy: admin coming-soon placeholder ──────────────────────────────────────
const AdminComingSoonPage = lazy(() => import('./pages/admin/AdminComingSoonPage'))

// ── Lazy: English Institute ───────────────────────────────────────────────────
const InstituteAdminDashboard = lazy(() => import('./pages/institute/admin/InstituteAdminDashboard'))
const InstituteLevelCreatePage = lazy(() => import('./pages/institute/admin/InstituteLevelCreatePage'))
const InstituteClassCreatePage = lazy(() => import('./pages/institute/admin/InstituteClassCreatePage'))
const InstituteTeacherDashboard = lazy(() => import('./pages/institute/teacher/InstituteTeacherDashboard'))
const InstituteStudentDashboard = lazy(() => import('./pages/institute/student/InstituteDashboard'))

// ── Lazy: settings, profile, calendar, error pages ───────────────────────────
const NotificationPreferencesPage = lazy(() => import('./pages/settings/NotificationPreferencesPage'))
const ProfilePage    = lazy(() => import('./pages/ProfilePage'))
const CalendarPage   = lazy(() => import('./pages/calendar/CalendarPage'))
const ForbiddenPage      = lazy(() => import('./pages/errors/ForbiddenPage'))
const UnauthorizedPage   = lazy(() => import('./pages/errors/UnauthorizedPage'))
const ServerErrorPage    = lazy(() => import('./pages/errors/ServerErrorPage'))

// ── Helpers ───────────────────────────────────────────────────────────────────

function RoleRedirect() {
  const { user } = useAuth()
  return <Navigate to={getDashboardPathByRole(user?.role)} replace />
}

function RedirectAdminWebhookDetail() {
  const { id } = useParams()
  return <Navigate to={`/dashboard/admin/webhooks/${id ?? ''}`} replace />
}

/** The apply form lives on the opportunity page itself; this keeps the /:id/apply link working. */
function OpportunityApplyRedirect() {
  const { id } = useParams()
  return <Navigate to={{ pathname: `/volunteer-opportunities/${id ?? ''}`, hash: '#apply' }} replace />
}

function RedirectPathsToLearningPaths() {
  const { slug } = useParams()
  const { search, hash } = useLocation()
  // keep ?src=wa and #enroll on the way, like the course/workshop redirects
  return <Navigate to={`${learningPathPublicPath({ slug })}${search}${hash}`} replace />
}

/**
 * Pathless layout route that isolates a cluster of lazy routes: if one chunk
 * fails to load or render, only this region degrades (calm Arabic fallback +
 * retry) instead of blanking the whole app. Suspense boundaries stay where
 * they are; suspension bubbles past this boundary untouched.
 */
function SectionBoundary() {
  return (
    <SectionErrorBoundary title="تعذّر تحميل هذه الصفحة">
      <Outlet />
    </SectionErrorBoundary>
  )
}

function App() {
  // Boot splash (index.html) fades out once the React tree is mounted; the
  // node is removed after its 450ms transition so it never intercepts events.
  useEffect(() => {
    const splash = document.getElementById('boot-splash')
    if (!splash) return
    splash.classList.add('bs-done')
    const t = window.setTimeout(() => splash.remove(), 600)
    return () => window.clearTimeout(t)
  }, [])

  return (
    <ErrorBoundary>
      <CookieConsentProvider>
      <BrowserRouter>
        <ScrollToTop />
        <AnalyticsListener />
        <AssessmentSparkWidget />
        <AppToaster />
        <AuthProvider>
          <PageAccessProvider>
          {/* one schedule clock for every program status / order on the page (useScheduleNow) */}
          <ScheduleClockProvider>
          <Routes>

            {/* ── Public routes Navbar + Footer layout ── */}
            <Route element={<Layout />}>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              {ALL_LEGAL_DOCUMENTS.map((doc) => (
                <Route
                  key={doc.route}
                  path={doc.route}
                  element={
                    <Suspense fallback={<RouteFallback />}>
                      <LegalPage />
                    </Suspense>
                  }
                />
              ))}
              <Route path="*" element={<NotFound />} />

              {/* ── SectionErrorBoundary: public catalog cluster ── */}
              <Route element={<SectionBoundary />}>
              {/* §4 the orientation page the navbar's «ابدأ رحلتك» points at. */}
              <Route path="/learn" element={<Suspense fallback={<RouteFallback />}><Learn /></Suspense>} />
              <Route path="/courses" element={<Suspense fallback={<RouteFallback />}><Courses /></Suspense>} />
              <Route path="/courses/:slug" element={<Suspense fallback={<RouteFallback />}><CourseDetails /></Suspense>} />
              <Route path="/workshops" element={<Suspense fallback={<RouteFallback />}><Workshops /></Suspense>} />
              <Route path="/workshops/:slug" element={<Suspense fallback={<RouteFallback />}><WorkshopDetails /></Suspense>} />
              <Route path="/courses/:slug/register" element={<Suspense fallback={<RouteFallback />}><Register /></Suspense>} />
              <Route path="/workshops/:slug/register" element={<Suspense fallback={<RouteFallback />}><Register /></Suspense>} />
              <Route path="/instructors" element={<Suspense fallback={<RouteFallback />}><Instructors /></Suspense>} />
              <Route path="/instructors/:slug" element={<Suspense fallback={<RouteFallback />}><InstructorDetail /></Suspense>} />
              <Route path="/about" element={<Suspense fallback={<RouteFallback />}><About /></Suspense>} />
              <Route path="/contact" element={<Suspense fallback={<RouteFallback />}><Contact /></Suspense>} />
              <Route path="/signup" element={<Suspense fallback={<RouteFallback />}><Signup /></Suspense>} />
              <Route path="/register" element={<Suspense fallback={<RouteFallback />}><Register /></Suspense>} />
              {/* the page behind the link in the ambassador invitation message (the token is in the URL fragment) */}
              <Route path="/ambassador-invitation" element={<Suspense fallback={<RouteFallback />}><AmbassadorInvitation /></Suspense>} />
              {/* the page behind the link in the instructor invitation message (the token is in the URL fragment) */}
              <Route path="/instructor-invitation" element={<Suspense fallback={<RouteFallback />}><InstructorInvitation /></Suspense>} />
              {/* the public share + join page of a program (workshop, or a course / one of its meetings) */}
              <Route path="/programs/:slug" element={<Suspense fallback={<RouteFallback />}><ProgramSharePage /></Suspense>} />
              <Route path="/programs/:slug/sessions/:code" element={<Suspense fallback={<RouteFallback />}><ProgramSharePage /></Suspense>} />
              {/* the page behind the evaluation link in the message sent after a program ends (the token is in the URL fragment) */}
              <Route path="/evaluate" element={<Suspense fallback={<RouteFallback />}><ProgramEvaluationPage /></Suspense>} />
              {import.meta.env.DEV && <Route path="/fake-payment/:paymentId" element={<Suspense fallback={<RouteFallback />}><FakePayment /></Suspense>} />}
              <Route path="/submit-workshop" element={<Suspense fallback={<RouteFallback />}><SubmitWorkshop /></Suspense>} />
              <Route path="/thank-you" element={<Suspense fallback={<RouteFallback />}><ThankYou /></Suspense>} />
              <Route path="/departments"  element={<Suspense fallback={<RouteFallback />}><Departments /></Suspense>} />
              <Route path="/themes"       element={<Navigate to="/tracks" replace />} />
              <Route path="/tracks"       element={<Suspense fallback={<RouteFallback />}><Tracks /></Suspense>} />
              <Route path="/paths"           element={<Navigate to="/learning-paths" replace />} />
              <Route path="/paths/:slug"     element={<RedirectPathsToLearningPaths />} />
              <Route path="/learning-paths" element={<Suspense fallback={<RouteFallback />}><LearningPaths /></Suspense>} />
              <Route path="/learning-paths/:slug" element={<Suspense fallback={<RouteFallback />}><LearningPathDetail /></Suspense>} />
              <Route path="/programs"     element={<Suspense fallback={<RouteFallback />}><Programs /></Suspense>} />
              <Route path="/platform"     element={<Suspense fallback={<RouteFallback />}><Platform /></Suspense>} />
              <Route path="/team"         element={<Suspense fallback={<RouteFallback />}><Team /></Suspense>} />
              <Route path="/ar/team"      element={<Suspense fallback={<RouteFallback />}><Team /></Suspense>} />
              <Route path="/impact"       element={<Suspense fallback={<RouteFallback />}><Impact /></Suspense>} />
              <Route path="/ar/impact"    element={<Suspense fallback={<RouteFallback />}><Impact /></Suspense>} />
              <Route path="/partnerships" element={<Suspense fallback={<RouteFallback />}><Partnerships /></Suspense>} />
              <Route path="/volunteer"          element={<Suspense fallback={<RouteFallback />}><Volunteer /></Suspense>} />
              <Route path="/volunteer/apply"   element={<Suspense fallback={<RouteFallback />}><VolunteerApply /></Suspense>} />
              <Route path="/volunteer-opportunities" element={<Suspense fallback={<RouteFallback />}><VolunteerOpportunities /></Suspense>} />
              <Route path="/volunteer-opportunities/:id" element={<Suspense fallback={<RouteFallback />}><VolunteerOpportunityDetails /></Suspense>} />
              <Route path="/volunteer-opportunities/:id/apply" element={<OpportunityApplyRedirect />} />
              <Route path="/consultants"       element={<Suspense fallback={<RouteFallback />}><ConsultantApply /></Suspense>} />
              <Route path="/ai-level"          element={<Suspense fallback={<RouteFallback />}><AiLevelAssessment /></Suspense>} />
              <Route path="/tracks/:trackSlug" element={<Suspense fallback={<RouteFallback />}><TrackLandingPage /></Suspense>} />
              <Route path="/ambassador"                      element={<Suspense fallback={<RouteFallback />}><AmbassadorProgram /></Suspense>} />
              <Route path="/ambassador/apply"            element={<Suspense fallback={<RouteFallback />}><AmbassadorApply /></Suspense>} />
              <Route path="/ambassador/application-success" element={<Suspense fallback={<RouteFallback />}><AmbassadorApplicationSuccess /></Suspense>} />
              <Route path="/join-trainer"           element={<Suspense fallback={<RouteFallback />}><TrainerApply /></Suspense>} />
              <Route path="/join-expert"            element={<Suspense fallback={<RouteFallback />}><ExpertApply /></Suspense>} />
              <Route path="/join-expert/success" element={<Suspense fallback={<RouteFallback />}><ExpertApplicationSuccess /></Suspense>} />
              <Route path="/support" element={<Suspense fallback={<RouteFallback />}><SupportPage /></Suspense>} />
              <Route path="/forms/:slug" element={<Suspense fallback={<RouteFallback />}><PublicFormPage /></Suspense>} />
              <Route path="/forms/:slug/s/:token" element={<Suspense fallback={<RouteFallback />}><PublicFormPage /></Suspense>} />
              <Route path="/partnerships/apply" element={<Suspense fallback={<RouteFallback />}><PartnershipApplyPage /></Suspense>} />
              <Route path="/certificates/verify/:code" element={<Suspense fallback={<RouteFallback />}><CertificateVerifyPage /></Suspense>} />
              <Route path="/checkout/:slug" element={<Suspense fallback={<RouteFallback />}><Checkout /></Suspense>} />
              <Route path="/verify" element={<Suspense fallback={<RouteFallback />}><Verify /></Suspense>} />
              <Route path="/fellowship" element={<Suspense fallback={<RouteFallback />}><Fellowship /></Suspense>} />
              <Route path="/business" element={<Suspense fallback={<RouteFallback />}><Business /></Suspense>} />
              <Route path="/knowledge" element={<Suspense fallback={<RouteFallback />}><KnowledgeHubPage /></Suspense>} />
              <Route path="/knowledge/:slug" element={<Suspense fallback={<RouteFallback />}><KnowledgeArticlePublicPage /></Suspense>} />
              <Route path="/401" element={<Suspense fallback={<RouteFallback />}><UnauthorizedPage /></Suspense>} />
              <Route path="/403" element={<Suspense fallback={<RouteFallback />}><ForbiddenPage /></Suspense>} />
              <Route path="/404" element={<NotFound />} />
              <Route path="/500" element={<Suspense fallback={<RouteFallback />}><ServerErrorPage /></Suspense>} />
              </Route>
            </Route>

            {/* ── Protected dashboard routes sidebar + topbar layout ── */}
            <Route element={<ProtectedRoute />}>
              {/* Pretty aliases → canonical dashboard URLs */}
              <Route path="/settings/notifications" element={<Navigate to="/dashboard/settings/notifications" replace />} />
              <Route path="/admin/integrations" element={<Navigate to="/dashboard/admin/integrations" replace />} />
              <Route path="/admin/integrations/whatsapp" element={<Navigate to="/dashboard/admin/integrations/whatsapp" replace />} />
              <Route path="/admin/integrations/email" element={<Navigate to="/dashboard/admin/integrations/email" replace />} />
              <Route path="/admin/calendar" element={<Navigate to="/dashboard/admin/calendar" replace />} />
              <Route path="/admin/webhooks" element={<Navigate to="/dashboard/admin/webhooks" replace />} />
              <Route path="/admin/webhooks/:id" element={<RedirectAdminWebhookDetail />} />
              <Route path="/admin/developer/api-tokens" element={<Navigate to="/dashboard/admin/developer/api-tokens" replace />} />
              <Route path="/admin/mobile-readiness" element={<Navigate to="/dashboard/admin/mobile-readiness" replace />} />
              <Route path="/admin/ai" element={<Navigate to="/dashboard/admin/ai" replace />} />
              <Route path="/admin/ai/automations" element={<Navigate to="/dashboard/admin/ai/automations" replace />} />
              <Route path="/admin/ai/insights" element={<Navigate to="/dashboard/admin/ai/insights" replace />} />
              <Route path="/admin/ai/usage" element={<Navigate to="/dashboard/admin/ai/usage" replace />} />
              <Route path="/partner/dashboard" element={<Navigate to="/dashboard/partner" replace />} />
              <Route path="/partner/programs" element={<Navigate to="/dashboard/partner/programs" replace />} />
              <Route path="/partner/reports" element={<Navigate to="/dashboard/partner/reports" replace />} />
              <Route path="/partner/documents" element={<Navigate to="/dashboard/partner/documents" replace />} />
              {/* The old marketing board is gone; its addresses land on «نظرة عامة». Outside DashboardAccessGuard on purpose: the manifest
                  still maps these paths to «التسويق» (organizational_departments.marketing), which would send anyone without that page to
                  their home first; the overview itself is guarded as usual. The API /operations/marketing stays. */}
              <Route path="/dashboard/marketing" element={<Navigate to={MARKETING_OVERVIEW_PATH} replace />} />
              <Route path="/dashboard/admin/marketing" element={<Navigate to={MARKETING_OVERVIEW_PATH} replace />} />
              {/* Same reason for the old content notices' address: the planner it opens is guarded as usual. */}
              <Route path="/dashboard/marketing/content" element={<Navigate to={MARKETING_PLANNER_PATH} replace />} />
              {/* Forced password change: ProtectedRoute sends every flagged user here and keeps them here; no dashboard shell. */}
              <Route path={PASSWORD_CHANGE_PATH} element={<Suspense fallback={<RouteFallback />}><ChangePasswordRequired /></Suspense>} />
              <Route
                element={
                  <Suspense fallback={<RouteFallback />}>
                    <DashboardLayout />
                  </Suspense>
                }
              >
                <Route element={<DashboardAccessGuard />}>
                  <Route path="/dashboard/teacher/*" element={<span className="sr-only" />} />

                  <Route path="/dashboard" element={<RoleRedirect />} />

                  {/* ── SectionErrorBoundary: super-admin cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/super-admin" element={<SuperAdminOverviewPage />} />
                  <Route path="/dashboard/super-admin/volunteer-requests" element={<Suspense fallback={<RouteFallback />}><VolunteerRequestsPage /></Suspense>} />
                  <Route path="/dashboard/super-admin/volunteer-requests/:id" element={<Suspense fallback={<RouteFallback />}><VolunteerRequestsPage /></Suspense>} />
                  <Route path="/dashboard/hr/volunteer-requests" element={<Suspense fallback={<RouteFallback />}><VolunteerRequestsPage /></Suspense>} />
                  <Route path="/dashboard/hr/volunteer-requests/:id" element={<Suspense fallback={<RouteFallback />}><VolunteerRequestsPage /></Suspense>} />
                  {/* Path B (the volunteer HR-profile form and its HR review) is cancelled: the only route into the team is a
                      public volunteer request that HR accepts and converts. Old bookmarks and e-mailed links still land somewhere useful. */}
                  <Route path="/dashboard/volunteer/hr-profile" element={<Navigate to="/volunteer" replace />} />
                  <Route path="/dashboard/hr/volunteers" element={<Navigate to="/dashboard/hr/volunteer-requests" replace />} />
                  <Route path="/dashboard/hr/volunteers/:id" element={<Navigate to="/dashboard/hr/volunteer-requests" replace />} />
                  <Route path="/dashboard/super-admin/ambassador-applications/:id?" element={<Suspense fallback={<RouteFallback />}><AmbassadorApplicationsPage /></Suspense>} />
                  <Route path="/dashboard/hr/ambassador-applications/:id?" element={<Suspense fallback={<RouteFallback />}><AmbassadorApplicationsPage /></Suspense>} />
                  <Route path="/dashboard/resources/courses" element={<Suspense fallback={<RouteFallback />}><ResourceCenterCoursesPage /></Suspense>} />
                  <Route path="/dashboard/super-admin/audit-logs" element={<SuperAdminAuditLogsPage />} />
                  <Route path="/dashboard/super-admin/product-updates" element={<Suspense fallback={<RouteFallback />}><ProductUpdatesPage /></Suspense>} />
                  <Route path="/dashboard/super-admin/financial-requests" element={<Suspense fallback={<RouteFallback />}><SuperAdminFinancialRequestsPage /></Suspense>} />
                  <Route
                    path="/dashboard/super-admin/crud/partnerships"
                    element={<Navigate to="/dashboard/super-admin/crud/partners" replace />}
                  />
                  <Route path="/dashboard/super-admin/crud/users/new" element={<Navigate to="/dashboard/super-admin/crud/users" replace />} />
                  <Route path="/dashboard/super-admin/crud/users/:id/edit" element={<Navigate to="/dashboard/super-admin/crud/users" replace />} />
                  <Route path="/dashboard/super-admin/crud/users/:id" element={<Navigate to="/dashboard/super-admin/crud/users" replace />} />

                  <Route path="/dashboard/super-admin/crud/users" element={<UsersManagementPage />} />
                  <Route path="/dashboard/super-admin/access-control" element={<AccessControlCenterPage />} />
                  <Route path="/dashboard/super-admin/crud/roles" element={<RolesPermissionsPage />} />
                  <Route path="/dashboard/super-admin/crud/permissions" element={<Suspense fallback={<RouteFallback />}><AdminPermissionConfigTreePage /></Suspense>} />
                  <Route path="/dashboard/super-admin/crud/departments" element={<DepartmentsManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/team" element={<TeamManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/students" element={<StudentsManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/instructors" element={<InstructorsManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/programs" element={<ProgramsManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/tracks" element={<Navigate to="/dashboard/super-admin/crud/learning-paths" replace />} />
                  <Route path="/dashboard/super-admin/crud/workshops" element={<WorkshopsManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/registrations" element={<RegistrationsManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/partners" element={<PartnersManagementPage />} />
                  <Route path="/dashboard/super-admin/crud/learning-paths" element={<Suspense fallback={<RouteFallback />}><LearningPathsManagementPage /></Suspense>} />
                  <Route
                    path="/dashboard/super-admin/crud/programs/:courseId/content"
                    element={<CourseContentManagerPage />}
                  />
                  <Route path="/dashboard/super-admin/crud/*" element={<Navigate to="/dashboard/super-admin" replace />} />
                  <Route path="/dashboard/super-admin/email-settings" element={<Suspense fallback={<RouteFallback />}><EmailSettingsPage /></Suspense>} />
                  <Route path="/dashboard/super-admin/attendance-settings" element={<Suspense fallback={<RouteFallback />}><AttendanceSettingsPage /></Suspense>} />
                  <Route path="/dashboard/super-admin/email-logs" element={<Suspense fallback={<RouteFallback />}><EmailLogsPage /></Suspense>} />

                  <Route path="/dashboard/admin/programs" element={<ProgramsManagementPage />} />
                  <Route path="/dashboard/admin/programs/:courseId" element={<Suspense fallback={<RouteFallback />}><ProgramDetailsPage /></Suspense>} />
                  </Route>

                  {/* ── SectionErrorBoundary: student LMS cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/student" element={<Dashboard />} />
                  <Route path="/dashboard/student/learning-paths" element={<Suspense fallback={<RouteFallback />}><StudentLearningPathsPage /></Suspense>} />
                  <Route path="/dashboard/student/learning-paths/:id" element={<Suspense fallback={<RouteFallback />}><StudentLearningPathDetailPage /></Suspense>} />
                  <Route path="/dashboard/student/courses" element={<StudentMyCoursesPage />} />
                  <Route path="/dashboard/student/learn/:courseId" element={<StudentCourseLearnPage />} />
                  <Route path="/dashboard/student/registrations" element={<StudentRegistrationsListPage />} />
                  <Route path="/dashboard/student/available-courses" element={<StudentAvailableCoursesPage />} />
                  <Route path="/dashboard/student/exams" element={<StudentExamsPage />} />
                  <Route path="/dashboard/student/classes/:groupId/announcements" element={<Suspense fallback={<RouteFallback />}><StudentClassAnnouncementsPage /></Suspense>} />
                  <Route path="/dashboard/student/calendar" element={<Suspense fallback={<RouteFallback />}><StudentCalendarPage /></Suspense>} />
                  <Route path="/dashboard/student/sessions/:sessionId" element={<Suspense fallback={<RouteFallback />}><StudentSessionDetailPage /></Suspense>} />
                  <Route path="/dashboard/student/courses/:courseId/placement-test" element={<PlacementTestPage />} />
                  <Route path="/dashboard/student/courses/:courseId/placement-result" element={<PlacementResultPage />} />
                  <Route path="/dashboard/student/courses/:courseId/oral-booking" element={<OralBookingPage />} />
                  {/* Student-prefixed top-level routes → redirect to existing pages */}
                  <Route path="/dashboard/student/certificates" element={<Navigate to="/dashboard/certificates" replace />} />
                  <Route path="/dashboard/student/notifications" element={<Navigate to="/dashboard/notifications" replace />} />
                  <Route path="/dashboard/student/calendar" element={<Navigate to="/calendar" replace />} />
                  <Route path="/dashboard/student/files" element={<Navigate to="/documents" replace />} />
                  <Route path="/dashboard/student/assistant" element={<Navigate to="/ai" replace />} />
                  <Route path="/dashboard/student/profile" element={<Navigate to="/dashboard/profile" replace />} />
                  <Route path="/dashboard/student/course-rating" element={<Navigate to="/dashboard/student/evaluation" replace />} />
                  <Route path="/dashboard/student/orders" element={<Suspense fallback={<RouteFallback />}><StudentOrdersPage /></Suspense>} />
                  <Route path="/dashboard/student/payment-success" element={<Suspense fallback={<RouteFallback />}><PaymentSuccessPage /></Suspense>} />
                  <Route path="/dashboard/student/institute" element={<Suspense fallback={<RouteFallback />}><InstituteStudentDashboard /></Suspense>} />
                  </Route>

                  {/* ── SectionErrorBoundary: instructor cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/instructor" element={<TeacherDashboard />} />
                  <Route path="/dashboard/instructor/learning-paths" element={<Suspense fallback={<RouteFallback />}><InstructorLearningPathsPage /></Suspense>} />
                  <Route path="/dashboard/instructor/learning-paths/:id" element={<Suspense fallback={<RouteFallback />}><InstructorLearningPathDetailPage /></Suspense>} />
                  <Route path="/dashboard/instructor/courses" element={<InstructorAssignedCoursesPage />} />
                  <Route path="/dashboard/instructor/courses/:courseId/content" element={<CourseContentManagerPage />} />
                  <Route path="/dashboard/instructor/courses/:courseId/placement-students" element={<InstructorPlacementStudentsPage />} />
                  <Route path="/dashboard/instructor/oral-assessments" element={<InstructorOralAssessmentsPage />} />
                  <Route path="/dashboard/instructor/availability" element={<InstructorAvailabilityPage />} />
                  <Route path="/dashboard/instructor/students" element={<InstructorAllStudentsPage />} />
                  <Route path="/dashboard/instructor/courses/:courseId/students" element={<InstructorCourseStudentsPage />} />
                  <Route path="/dashboard/instructor/quizzes" element={<Suspense fallback={<RouteFallback />}><InstructorQuizzesHubPage /></Suspense>} />
                  <Route path="/dashboard/instructor/courses/:courseId/quizzes" element={<Suspense fallback={<RouteFallback />}><InstructorQuizzesPage /></Suspense>} />
                  <Route path="/dashboard/instructor/placement-tests" element={<InstructorPlacementTestsPage />} />
                  <Route path="/dashboard/instructor/classes" element={<InstructorClassesPage />} />
                  <Route path="/dashboard/instructor/classes/:groupId/:tab" element={<Suspense fallback={<RouteFallback />}><InstructorClassWorkspacePage /></Suspense>} />
                  <Route path="/dashboard/instructor/calendar" element={<Suspense fallback={<RouteFallback />}><InstructorCalendarPage /></Suspense>} />
                  <Route element={<EnglishInstituteGuard />}>
                    <Route path="/dashboard/instructor/institute" element={<Suspense fallback={<RouteFallback />}><InstituteTeacherDashboard /></Suspense>} />
                  </Route>
                  <Route path="/dashboard/instructor/classes/:groupId/sessions/:sessionId" element={<Suspense fallback={<RouteFallback />}><InstructorSessionDetailPage /></Suspense>} />
                  <Route path="/dashboard/instructor/workshops" element={<InstructorAssignedCoursesPage />} />
                  </Route>

                  {/* ── SectionErrorBoundary: admin home / executive / partner / finance cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/admin" element={<AdminDashboard />} />
                  <Route path="/dashboard/executive" element={<OperationsDashboardPage />} />

                  <Route path="/dashboard/partner" element={<PartnerDashboardPage />} />
                  <Route path="/dashboard/partner/programs" element={<PartnerProgramsPage />} />
                  <Route path="/dashboard/partner/reports" element={<PartnerReportsPage />} />
                  <Route path="/dashboard/partner/documents" element={<PartnerDocumentsPage />} />

                  <Route path="/dashboard/executive/operations" element={<OperationsDashboardPage />} />
                  <Route path="/dashboard/executive/kpi" element={<KpiAdminPage />} />
                  <Route path="/dashboard/executive/reports" element={<ReportsAdminPage />} />
                  <Route path="/dashboard/executive/programs" element={<ProgramsManagementPage />} />
                  <Route path="/dashboard/executive/financial-requests" element={<Suspense fallback={<RouteFallback />}><ExecutiveFinancialRequestsPage /></Suspense>} />
                  <Route path="/dashboard/finance" element={<FinanceDashboardPage />} />
                  <Route path="/dashboard/finance/payments" element={<FinancePaymentsPage />} />
                  <Route path="/dashboard/finance/transactions" element={<FinanceTransactionsPage />} />
                  <Route path="/dashboard/finance/orders" element={<Suspense fallback={<RouteFallback />}><FinanceOrdersPage /></Suspense>} />
                  <Route path="/dashboard/finance/invoices" element={<Suspense fallback={<RouteFallback />}><FinanceInvoicesPage /></Suspense>} />
                  <Route path="/dashboard/finance/financial-requests" element={<Suspense fallback={<RouteFallback />}><FinanceFinancialRequestsPage /></Suspense>} />
                  <Route path="/dashboard/finance/accounts" element={<Suspense fallback={<RouteFallback />}><FinanceAccountsPage /></Suspense>} />
                  <Route path="/dashboard/finance/chart-of-accounts" element={<Suspense fallback={<RouteFallback />}><ChartOfAccountsPage /></Suspense>} />
                  <Route path="/dashboard/finance/expenses" element={<Suspense fallback={<RouteFallback />}><ExpenseManagementPage /></Suspense>} />
                  <Route path="/dashboard/finance/revenues" element={<Suspense fallback={<RouteFallback />}><RevenueManagementPage /></Suspense>} />
                  <Route path="/dashboard/finance/manual-payments" element={<Suspense fallback={<RouteFallback />}><FinanceManualPaymentsPage /></Suspense>} />
                  <Route path="/dashboard/finance/payment-reconciliations" element={<Suspense fallback={<RouteFallback />}><FinancePaymentReconciliationsPage /></Suspense>} />
                  <Route path="/dashboard/finance/program-approvals" element={<Suspense fallback={<RouteFallback />}><ProgramApprovalsPage /></Suspense>} />
                  </Route>

                  {/* ── SectionErrorBoundary: quality cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/quality" element={<QualityDashboardPage />} />
                  <Route path="/dashboard/quality/reviews" element={<QualityReviewsPage />} />
                  <Route path="/dashboard/quality/workshops" element={<Navigate to="/dashboard/admin/workshop-requests" replace />} />
                  <Route path="/dashboard/quality/workshops/:id" element={<Navigate to="/dashboard/admin/workshop-requests" replace />} />
                  <Route path="/dashboard/quality/incidents" element={<QualityIncidentsPage />} />
                  <Route path="/dashboard/quality/corrective-actions" element={<QualityCorrectiveActionsPage />} />
                  <Route path="/dashboard/quality/checklists" element={<QualityChecklistsPage />} />
                  <Route path="/dashboard/quality/compliance" element={<QualityCompliancePage />} />
                  <Route path="/dashboard/quality/governance" element={<QualityGovernancePage />} />
                  <Route path="/dashboard/quality/audit-logs" element={<QualityAuditLogsPage />} />
                  <Route path="/dashboard/quality/reports" element={<QualityReportsPage />} />
                  <Route path="/dashboard/quality/team" element={<QualityTeamPage />} />
                  </Route>

                  {/* ── SectionErrorBoundary: HR / marketing / support / ops cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/hr" element={<HrDashboardPage />} />
                  <Route path="/dashboard/hr/my-requests" element={<HrMyRequestsPage />} />
                  <Route path="/dashboard/hr/incoming-requests" element={<HrIncomingRequestsPage />} />
                  <Route path="/dashboard/hr/volunteer-points-approval" element={<Suspense fallback={<RouteFallback />}><HrVolunteerPointsApprovalPage /></Suspense>} />
                  <Route path="/dashboard/hr/opportunities" element={<Suspense fallback={<RouteFallback />}><HrOpportunitiesPage /></Suspense>} />
                  <Route path="/dashboard/hr/team" element={<HrTeamPage />} />
                  <Route path="/dashboard/hr/instructors" element={<HrInstructorsPage />} />
                  <Route path="/dashboard/hr/departments" element={<HrDepartmentsPage />} />
                  <Route path="/dashboard/hr/onboarding" element={<HrOnboardingPage />} />
                  <Route path="/dashboard/hr/tasks" element={<HrTasksPage />} />
                  <Route path="/dashboard/hr/documents" element={<HrDocumentsPage />} />
                  <Route path="/dashboard/support" element={<OpsSupportTicketsPage />} />
                  <Route path="/dashboard/support/:id" element={<OpsSupportTicketDetailPage />} />
                  <Route path="/dashboard/volunteer" element={<Suspense fallback={<RouteFallback />}><AcceptedVolunteersPage /></Suspense>} />
                  <Route path="/dashboard/ops/volunteers" element={<OpsVolunteersPage />} />
                  <Route path="/dashboard/volunteer/:id" element={<OpsVolunteerDetailPage />} />
                  <Route path="/dashboard/department" element={<OpsDepartmentsPage />} />
                  <Route path="/dashboard/department/programs" element={<ProgramsManagementPage />} />
                  <Route path="/dashboard/department/financial-requests" element={<Suspense fallback={<RouteFallback />}><DepartmentFinancialRequestsPage /></Suspense>} />
                  <Route path="/dashboard/department/hr-requests" element={<HrMyRequestsPage />} />
                  <Route path="/dashboard/operations/board" element={<Suspense fallback={<RouteFallback />}><OperationsBoardPage /></Suspense>} />
                  <Route path="/dashboard/operations/meeting-reports" element={<Suspense fallback={<RouteFallback />}><MeetingReportsPage /></Suspense>} />
                  <Route path="/dashboard/operations/weekly-reports" element={<Suspense fallback={<RouteFallback />}><WeeklyReportsPage /></Suspense>} />
                  <Route path="/dashboard/operations/impact-points" element={<Suspense fallback={<RouteFallback />}><ImpactPointsPage /></Suspense>} />
                  <Route path="/dashboard/department/meeting-lounge" element={<MeetingLoungePage />} />
                  <Route path="/dashboard/department/meeting-lounge/:id" element={<OpsMeetingDetailPage />} />
                  <Route path="/dashboard/department/permissions" element={<Suspense fallback={<RouteFallback />}><DepartmentPermissionTreePage /></Suspense>} />
                  <Route path="/dashboard/department/structure" element={<Suspense fallback={<RouteFallback />}><DepartmentStructurePage /></Suspense>} />
                  <Route path="/dashboard/department/:id" element={<OpsDepartmentDetailPage />} />
                  </Route>

                  {/* ── SectionErrorBoundary: tech-admin / manager dashboards cluster ── */}
                  <Route element={<SectionBoundary />}>
                  {/* ── Tech Admin dedicated dashboard ── */}
                  <Route path="/dashboard/tech-admin" element={<Suspense fallback={<RouteFallback />}><TechAdminDashboardPage /></Suspense>} />
                  <Route path="/dashboard/tech-admin/learning-paths" element={<Suspense fallback={<RouteFallback />}><LearningPathsManagementPage /></Suspense>} />
                  <Route path="/dashboard/tech-admin/department-dashboards" element={<Suspense fallback={<RouteFallback />}><TechDepartmentDashboardsPage /></Suspense>} />
                  <Route path="/dashboard/executive/command-center" element={<Suspense fallback={<RouteFallback />}><ExecutiveCommandCenterPage /></Suspense>} />

                  {/* ── Dedicated manager home pages ── */}
                  <Route path="/dashboard/programs-manager" element={<ProgramsManagerDashboardPage />} />
                  <Route path="/dashboard/programs-manager/learning-paths" element={<Suspense fallback={<RouteFallback />}><LearningPathsManagementPage /></Suspense>} />
                  <Route path="/dashboard/operations-manager" element={<OperationsManagerDashboardPage />} />
                  <Route path="/dashboard/partnerships-manager" element={<PartnershipsManagerDashboardPage />} />
                  <Route path="/dashboard/community-manager" element={<CommunityManagerDashboardPage />} />
                  <Route path="/dashboard/section-lead" element={<SectionLeadDashboardPage />} />
                  <Route path="/dashboard/ai-department" element={<AiDepartmentDashboardPage />} />
                  <Route path="/dashboard/department-workspace" element={<DepartmentWorkspacePage />} />

                  <Route path="/dashboard/members" element={<Suspense fallback={<RouteFallback />}><MembersPage /></Suspense>} />
                  </Route>

                  {/* ── SectionErrorBoundary: shared platform pages cluster ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/notifications" element={<NotificationsCenterPage />} />
                  <Route path="/dashboard/profile" element={<ProfilePage />} />
                  <Route path="/dashboard/ambassador/profile" element={<Suspense fallback={<RouteFallback />}><AmbassadorProfilePage /></Suspense>} />
                  <Route path="/dashboard/settings" element={<Navigate to="/dashboard/settings/notifications" replace />} />
                  <Route path="/dashboard/settings/notifications" element={<NotificationPreferencesPage />} />
                  <Route path="/documents" element={<DocumentsPage />} />
                  <Route path="/calendar" element={<CalendarPage />} />
                  <Route path="/ai" element={<AiWorkspacePage />} />
                  </Route>

                  {/* ── SectionErrorBoundary: student LMS cluster (continued) ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/student/sessions" element={<StudentSessionsPage />} />
                  <Route path="/dashboard/student/attendance" element={<StudentAttendancePage />} />
                  <Route path="/dashboard/student/materials" element={<StudentMaterialsPage />} />
                  <Route path="/dashboard/student/assignments/:submissionId?" element={<StudentAssignmentsPage />} />
                  <Route path="/dashboard/student/progress" element={<StudentProgressPage />} />
                  <Route path="/dashboard/student/evaluation" element={<Navigate to="/dashboard/student" replace />} />
                  <Route path="/dashboard/certificates" element={<Suspense fallback={<RouteFallback />}><StudentCertificatesLmsPage /></Suspense>} />
                  <Route path="/dashboard/student/my-certificates" element={<Suspense fallback={<RouteFallback />}><StudentCertificatesLmsPage /></Suspense>} />
                  <Route path="/dashboard/learning" element={<StudentLearningHubPage />} />
                  <Route path="/dashboard/courses/:courseId/modules" element={<CourseModulesPage />} />
                  <Route path="/dashboard/courses/:courseId/content" element={<CourseContentManagerPage />} />
                  <Route path="/dashboard/admin/courses" element={<AdminLmsMaterialsPage />} />
                  <Route path="/dashboard/admin/evaluations" element={<AdminLmsEvaluationsPage />} />
                  <Route path="/dashboard/admin/progress" element={<AdminLmsProgressPage />} />
                  <Route path="/dashboard/admin/institute" element={<InstituteAdminDashboard />} />
                  <Route path="/dashboard/admin/institute/levels/new" element={<Suspense fallback={<RouteFallback />}><InstituteLevelCreatePage /></Suspense>} />
                  <Route path="/dashboard/admin/institute/levels/:id/edit" element={<Suspense fallback={<RouteFallback />}><InstituteLevelCreatePage /></Suspense>} />
                  <Route path="/dashboard/admin/institute/classes/new" element={<Suspense fallback={<RouteFallback />}><InstituteClassCreatePage /></Suspense>} />
                  <Route path="/dashboard/admin/institute/classes/:id/edit" element={<Suspense fallback={<RouteFallback />}><InstituteClassCreatePage /></Suspense>} />
                  <Route path="/dashboard/executive/departments" element={<OpsDepartmentsPage />} />
                  <Route path="/dashboard/admin/lms/courses/:courseId/content" element={<CourseContentManagerPage />} />
                  <Route path="/dashboard/lessons/:lessonId" element={<LessonPlayerPage />} />
                  <Route path="/dashboard/quizzes/:quizId" element={<QuizTakePage />} />
                  </Route>

                  {/* ── SectionErrorBoundary: instructor cluster (continued) ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/instructor/sessions" element={<InstructorSessionsPage />} />
                  <Route path="/dashboard/instructor/attendance" element={<InstructorAttendancePage />} />
                  <Route path="/dashboard/instructor/programs/:courseId/attendance" element={<Suspense fallback={<RouteFallback />}><InstructorProgramAttendancePage /></Suspense>} />
                  <Route path="/dashboard/instructor/attendance/dashboard" element={<Suspense fallback={<RouteFallback />}><InstructorAttendanceDashboardPage /></Suspense>} />
                  <Route path="/dashboard/instructor/attendance/reports" element={<Suspense fallback={<RouteFallback />}><InstructorAttendanceReportsPage /></Suspense>} />
                  <Route path="/dashboard/instructor/submissions/:submissionId?" element={<InstructorSubmissionsPage />} />
                  <Route path="/dashboard/instructor/assignments/dashboard" element={<Suspense fallback={<RouteFallback />}><InstructorAssignmentDashboardPage /></Suspense>} />
                  <Route path="/dashboard/instructor/assignments/missing-submissions" element={<Suspense fallback={<RouteFallback />}><InstructorMissingSubmissionsPage /></Suspense>} />
                  </Route>

                  {/* ── SectionErrorBoundary: admin cluster (LMS / ops / finance / certificates / integrations) ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/admin/lms/sessions" element={<AdminLmsSessionsPage />} />
                  <Route path="/dashboard/admin/lms/attendance" element={<AdminLmsAttendancePage />} />
                  <Route path="/dashboard/admin/lms/assignments" element={<AdminLmsAssignmentsPage />} />
                  <Route path="/dashboard/admin/lms/materials" element={<AdminLmsMaterialsPage />} />
                  <Route path="/dashboard/admin/lms/evaluations" element={<AdminLmsEvaluationsPage />} />
                  <Route path="/dashboard/admin/lms/progress" element={<AdminLmsProgressPage />} />
                  <Route path="/dashboard/admin/operations" element={<OperationsDashboardPage />} />
                  <Route path="/dashboard/admin/departments" element={<OpsDepartmentsPage />} />
                  <Route path="/dashboard/admin/departments/:id" element={<OpsDepartmentDetailPage />} />
                  <Route path="/dashboard/admin/tasks" element={<OpsTasksListPage />} />
                  <Route path="/dashboard/admin/tasks/kanban" element={<OpsTasksKanbanPage />} />
                  <Route path="/dashboard/admin/tasks/my" element={<OpsTasksMyPage />} />
                  <Route path="/dashboard/admin/tasks/overdue" element={<OpsTasksOverduePage />} />
                  <Route path="/dashboard/admin/meetings" element={<OpsMeetingsPage />} />
                  <Route path="/dashboard/admin/meetings/:id" element={<OpsMeetingDetailPage />} />
                  <Route path="/dashboard/admin/forms" element={<OpsFormsPage />} />
                  <Route path="/dashboard/admin/forms/create" element={<OpsFormCreatePage />} />
                  <Route path="/dashboard/admin/forms/templates" element={<OpsFormTemplatesPage />} />
                  <Route path="/dashboard/admin/forms/analytics" element={<OpsFormsAnalyticsPage />} />
                  <Route path="/dashboard/admin/forms/:id" element={<OpsFormDetailPage />} />
                  <Route path="/dashboard/admin/volunteers" element={<OpsVolunteersPage />} />
                  <Route path="/dashboard/admin/volunteers/:id" element={<OpsVolunteerDetailPage />} />
                  <Route path="/dashboard/admin/partners" element={<OpsPartnersPage />} />
                  <Route path="/dashboard/admin/partnership-requests" element={<OpsPartnershipRequestsPage />} />
                  <Route path="/dashboard/admin/consultant-applications" element={<Suspense fallback={<RouteFallback />}><OpsConsultantApplicationsPage /></Suspense>} />
                  <Route path="/dashboard/admin/visitor-analytics" element={<Suspense fallback={<RouteFallback />}><VisitorAnalyticsPage /></Suspense>} />
                  <Route path="/dashboard/admin/catalog-import" element={<Suspense fallback={<RouteFallback />}><CatalogImportPage /></Suspense>} />
                  <Route path="/dashboard/admin/support-tickets" element={<OpsSupportTicketsPage />} />
                  <Route path="/dashboard/admin/support-tickets/:id" element={<OpsSupportTicketDetailPage />} />

                  {/* ── Internal Tech Tickets ── */}
                  <Route path="/dashboard/tickets" element={<Suspense fallback={<RouteFallback />}><TicketSubmitPage /></Suspense>} />
                  <Route path="/dashboard/tickets/new" element={<Suspense fallback={<RouteFallback />}><TicketSubmitPage /></Suspense>} />
                  <Route path="/dashboard/workspace" element={<Suspense fallback={<RouteFallback />}><AssigneeWorkspacePage /></Suspense>} />
                  {/* the old, tickets-only address: e-mails, bells and bookmarks sent before the rename still land on the page */}
                  <Route path="/dashboard/tickets/workspace" element={<LegacyWorkspaceRedirect />} />
                  <Route path="/dashboard/tickets/admin" element={<Suspense fallback={<RouteFallback />}><TicketTechAdminDashboardPage /></Suspense>} />
                  <Route path="/dashboard/tickets/:id" element={<Suspense fallback={<RouteFallback />}><TicketDetailPage /></Suspense>} />
                  <Route path="/dashboard/admin/department-units" element={<Suspense fallback={<RouteFallback />}><DepartmentUnitsPage /></Suspense>} />
                  <Route path="/dashboard/admin/team-members" element={<Suspense fallback={<RouteFallback />}><TeamMembersPage /></Suspense>} />
                  <Route path="/dashboard/admin/finance" element={<FinanceDashboardPage />} />
                  <Route path="/dashboard/admin/finance/payments" element={<FinancePaymentsPage />} />
                  <Route path="/dashboard/admin/finance/transactions" element={<FinanceTransactionsPage />} />
                  <Route path="/dashboard/admin/finance/orders" element={<Suspense fallback={<RouteFallback />}><FinanceOrdersPage /></Suspense>} />
                  <Route path="/dashboard/admin/finance/invoices" element={<Suspense fallback={<RouteFallback />}><FinanceInvoicesPage /></Suspense>} />
                  <Route path="/dashboard/admin/finance/financial-requests" element={<Suspense fallback={<RouteFallback />}><FinanceFinancialRequestsPage /></Suspense>} />
                  <Route path="/dashboard/admin/finance/accounts" element={<Suspense fallback={<RouteFallback />}><FinanceAccountsPage /></Suspense>} />
                  <Route path="/dashboard/admin/finance/manual-payments" element={<Suspense fallback={<RouteFallback />}><FinanceManualPaymentsPage /></Suspense>} />
                  <Route path="/dashboard/admin/finance/payment-reconciliations" element={<Suspense fallback={<RouteFallback />}><FinancePaymentReconciliationsPage /></Suspense>} />
                  <Route path="/dashboard/admin/coupons" element={<CouponsAdminPage />} />
                  <Route path="/dashboard/admin/scholarships" element={<ScholarshipsAdminPage />} />
                  <Route path="/dashboard/admin/certificates" element={<Suspense fallback={<RouteFallback />}><AdminCertificatesLmsPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/issue" element={<Suspense fallback={<RouteFallback />}><AdminCertificateIssuePage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/templates" element={<Suspense fallback={<RouteFallback />}><AdminCertificateTemplatesPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/templates/:id/designer" element={<Suspense fallback={<RouteFallback />}><AdminCertificateDesignerPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/batches" element={<Suspense fallback={<RouteFallback />}><AdminCertificateBatchesPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/batches/:batchId" element={<Suspense fallback={<RouteFallback />}><AdminCertificateBatchesPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/overview" element={<Suspense fallback={<RouteFallback />}><AdminCertificatesLmsPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/analytics" element={<Suspense fallback={<RouteFallback />}><AdminCertificateAnalyticsPage /></Suspense>} />
                  <Route path="/dashboard/admin/certificates/:id" element={<Suspense fallback={<RouteFallback />}><AdminCertificateDetailPage /></Suspense>} />
                  <Route path="/dashboard/programs-manager/certificates" element={<Suspense fallback={<RouteFallback />}><AdminCertificatesLmsPage /></Suspense>} />
                  <Route path="/dashboard/programs-manager/certificates/issue" element={<Suspense fallback={<RouteFallback />}><AdminCertificateIssuePage /></Suspense>} />
                  <Route path="/dashboard/admin/quality" element={<QualityAdminPage />} />
                  <Route path="/dashboard/admin/kpi" element={<KpiAdminPage />} />
                  <Route path="/dashboard/admin/reports" element={<ReportsAdminPage />} />
                  <Route path="/dashboard/admin/registrations" element={<Suspense fallback={<RouteFallback />}><AdminRegistrationsPage /></Suspense>} />
                  <Route path="/dashboard/admin/knowledge" element={<AdminKnowledgeHubPage />} />
                  <Route path="/dashboard/admin/knowledge/categories" element={<AdminKnowledgeCategoriesPage />} />
                  <Route path="/dashboard/admin/knowledge/articles/create" element={<AdminKnowledgeArticleCreatePage />} />
                  <Route path="/dashboard/admin/knowledge/articles/:id/edit" element={<AdminKnowledgeArticleEditPage />} />
                  <Route path="/dashboard/admin/modules" element={<AdminModulesPage />} />
                  <Route path="/dashboard/admin/lessons" element={<AdminLessonsPage />} />
                  <Route path="/dashboard/admin/quizzes" element={<AdminQuizzesPage />} />
                  <Route path="/dashboard/admin/automations" element={<AdminAutomationsPage />} />
                  <Route path="/dashboard/admin/automations/runs" element={<AdminAutomationRunsPage />} />
                  <Route path="/dashboard/admin/documents" element={<AdminDocumentsPage />} />
                  <Route path="/dashboard/admin/audit-logs" element={<AdminAuditLogsPage />} />
                  <Route path="/dashboard/admin/platform-scale" element={<PlatformScaleDashboardPage />} />
                  <Route path="/dashboard/admin/integrations" element={<AdminIntegrationsPage />} />
                  <Route path="/dashboard/admin/integrations/whatsapp" element={<WhatsAppIntegrationPage />} />
                  <Route path="/dashboard/admin/integrations/email" element={<EmailIntegrationPage />} />
                  <Route path="/dashboard/admin/calendar" element={<CalendarPage />} />
                  <Route path="/dashboard/admin/webhooks" element={<AdminWebhooksPage />} />
                  <Route path="/dashboard/admin/webhooks/:id" element={<AdminWebhookDetailPage />} />
                  <Route path="/dashboard/admin/developer/api-tokens" element={<AdminApiTokensPage />} />
                  <Route path="/dashboard/admin/mobile-readiness" element={<AdminMobileReadinessPage />} />
                  <Route path="/dashboard/admin/ai" element={<AdminAiCommandCenterPage />} />
                  <Route path="/dashboard/admin/ai/expert-applications" element={<AdminExpertApplicationsPage />} />
                  <Route path="/dashboard/admin/trainers/applications" element={<AdminTrainerApplicationsPage />} />
                  <Route path="/dashboard/admin/ai/automations" element={<AdminAiAutomationsPage />} />
                  <Route path="/dashboard/admin/ai/insights" element={<AdminAiInsightsPage />} />
                  <Route path="/dashboard/admin/ai/usage" element={<AdminAiUsagePage />} />
                  <Route path="/dashboard/admin/workshop-requests" element={<Suspense fallback={<RouteFallback />}><WorkshopRequestsPage /></Suspense>} />
                  <Route path="/dashboard/admin/workshop-requests/rejection-notices" element={<Suspense fallback={<RouteFallback />}><WorkshopRejectionNoticesPage /></Suspense>} />
                  <Route path="/dashboard/admin/workshop-requests/:id" element={<Suspense fallback={<RouteFallback />}><WorkshopRequestDetailPage /></Suspense>} />
                  <Route path="/dashboard/marketing/materials" element={<Suspense fallback={<RouteFallback />}><MarketingMaterialsPage /></Suspense>} />
                  <Route path="/dashboard/marketing/materials/:type/:id/preview" element={<Suspense fallback={<RouteFallback />}><MarketingMaterialPreviewPage /></Suspense>} />
                  {/* «مخطط المحتوى»: the card of a piece is a routed window over the planner (deep link /dashboard/marketing/planner/pieces/:id). */}
                  {/* «نظرة عامة»: the marketing manager's landing page (inside the planner capability, so the same access rule). */}
                  <Route path="/dashboard/marketing/planner/overview" element={<Suspense fallback={<RouteFallback />}><MarketingOverviewPage /></Suspense>} />
                  {/* «نتائج الحملات» and «صلاحيات المنصات»: pages under the planner capability; their tabs need can.resultsPage / can.managePlatformOwners and the API decides. */}
                  <Route path="/dashboard/marketing/planner/results" element={<Suspense fallback={<RouteFallback />}><MarketingResultsPage /></Suspense>} />
                  <Route path="/dashboard/marketing/planner/platform-owners" element={<Suspense fallback={<RouteFallback />}><MarketingPlatformOwnersPage /></Suspense>} />
                  <Route path="/dashboard/marketing/planner" element={<Suspense fallback={<RouteFallback />}><MarketingPlannerPage /></Suspense>} />
                  <Route path="/dashboard/marketing/planner/pieces/:id" element={<Suspense fallback={<RouteFallback />}><MarketingPlannerPage /></Suspense>} />
                  {/* «إضافة محتوى», «استيراد Excel» and «إنشاء خطة الورشة»: routed windows over the planner, under its path (same page access). */}
                  <Route path="/dashboard/marketing/planner/new" element={<Suspense fallback={<RouteFallback />}><MarketingPlannerPage /></Suspense>} />
                  <Route path="/dashboard/marketing/planner/import" element={<Suspense fallback={<RouteFallback />}><MarketingPlannerPage /></Suspense>} />
                  <Route path="/dashboard/marketing/planner/campaigns/:campaignId/workshop-plan" element={<Suspense fallback={<RouteFallback />}><MarketingPlannerPage /></Suspense>} />
                  {/* «نتائج الحملة»: a window over the planner, opened from its campaign bar and from the overview's campaign rows. */}
                  <Route path="/dashboard/marketing/planner/campaigns/:campaignId/results" element={<Suspense fallback={<RouteFallback />}><MarketingPlannerPage /></Suspense>} />
                  <Route path="/dashboard/programs/insights" element={<Suspense fallback={<RouteFallback />}><ProgramsInsightsPage /></Suspense>} />
                  <Route path="/dashboard/quality/insights" element={<Suspense fallback={<RouteFallback />}><QualityInsightsPage /></Suspense>} />
                  </Route>

                  {/* ── Admin alias routes (requirement list) redirect to canonical paths ── */}
                  <Route path="/dashboard/admin/workshops" element={<Navigate to="/dashboard/super-admin/crud/workshops" replace />} />
                  <Route path="/dashboard/admin/sessions" element={<Navigate to="/dashboard/admin/lms/sessions" replace />} />
                  <Route path="/dashboard/admin/attendance" element={<Navigate to="/dashboard/admin/lms/attendance" replace />} />
                  <Route path="/dashboard/admin/assignments" element={<Navigate to="/dashboard/admin/lms/assignments" replace />} />
                  <Route path="/dashboard/admin/materials" element={<Navigate to="/dashboard/admin/lms/materials" replace />} />
                  <Route path="/dashboard/admin/evaluations" element={<Navigate to="/dashboard/admin/lms/evaluations" replace />} />
                  <Route path="/dashboard/admin/progress" element={<Navigate to="/dashboard/admin/lms/progress" replace />} />
                  <Route path="/dashboard/admin/volunteer-requests" element={<Navigate to="/dashboard/super-admin/volunteer-requests" replace />} />
                  <Route path="/dashboard/admin/grants" element={<Navigate to="/dashboard/admin/scholarships" replace />} />
                  <Route path="/dashboard/admin/quality-review" element={<Navigate to="/dashboard/admin/quality" replace />} />
                  <Route path="/dashboard/admin/performance-indicators" element={<Navigate to="/dashboard/admin/kpi" replace />} />
                  <Route path="/dashboard/admin/analytics-reports" element={<Navigate to="/dashboard/admin/reports" replace />} />
                  <Route path="/dashboard/admin/knowledge-base" element={<Navigate to="/dashboard/admin/knowledge" replace />} />
                  <Route path="/dashboard/admin/knowledge-categories" element={<Navigate to="/dashboard/admin/knowledge/categories" replace />} />
                  <Route path="/dashboard/admin/educational-units" element={<Navigate to="/dashboard/admin/modules" replace />} />
                  <Route path="/dashboard/admin/tests" element={<Navigate to="/dashboard/admin/quizzes" replace />} />
                  <Route path="/dashboard/admin/development" element={<Navigate to="/dashboard/admin/automations" replace />} />
                  <Route path="/dashboard/admin/admin-documents" element={<Navigate to="/dashboard/admin/documents" replace />} />
                  <Route path="/dashboard/admin/audit-log" element={<Navigate to="/dashboard/admin/audit-logs" replace />} />
                  <Route path="/dashboard/admin/platform-growth" element={<Navigate to="/dashboard/admin/platform-scale" replace />} />
                  <Route path="/dashboard/admin/developer-tokens" element={<Navigate to="/dashboard/admin/developer/api-tokens" replace />} />
                  <Route path="/dashboard/admin/admin-calendar" element={<Navigate to="/dashboard/admin/calendar" replace />} />
                  <Route path="/dashboard/admin/training-program-requests" element={<Navigate to="/dashboard/admin/workshop-requests" replace />} />
                  <Route path="/dashboard/admin/general-reports" element={<Navigate to="/dashboard/admin/reports" replace />} />
                  <Route path="/dashboard/admin/settings" element={<Navigate to="/dashboard/settings/notifications" replace />} />
                  <Route path="/dashboard/admin/notifications" element={<Navigate to="/dashboard/notifications" replace />} />
                  <Route path="/dashboard/admin/notification-preferences" element={<Navigate to="/dashboard/settings/notifications" replace />} />
                  <Route path="/dashboard/admin/files" element={<Navigate to="/documents" replace />} />
                  <Route path="/dashboard/admin/ai-assistant" element={<Navigate to="/ai" replace />} />
                  <Route path="/dashboard/admin/profile" element={<Navigate to="/dashboard/profile" replace />} />
                  <Route path="/dashboard/admin/members" element={<Navigate to="/dashboard/members" replace />} />

                  {/* ── Admin placeholder routes sidebar links hidden behind
                      LEGACY_HIDDEN.comingSoonAdminLinks (src/lib/featureFlags.ts, applied in
                      dashboardSidebar.tsx); routes stay reachable by URL. Deletion gated later. ── */}
                  {/* ── SectionErrorBoundary: admin placeholder / shortcut pages ── */}
                  <Route element={<SectionBoundary />}>
                  <Route path="/dashboard/admin/users" element={<Suspense fallback={<RouteFallback />}><AdminComingSoonPage /></Suspense>} />

                  {/* ── Admin-wide sidebar shortcut paths (no /admin/ prefix) ── */}
                  <Route path="/dashboard/courses" element={<Navigate to="/dashboard/admin/programs" replace />} />
                  <Route path="/dashboard/programs" element={<Navigate to="/dashboard/admin/programs" replace />} />
                  <Route path="/dashboard/reports" element={<Navigate to="/dashboard/admin/reports" replace />} />
                  <Route path="/dashboard/students" element={<Suspense fallback={<RouteFallback />}><StudentsManagementPage pageTitle="الطلاب المشرف" /></Suspense>} />
                  <Route path="/dashboard/registrations" element={<Suspense fallback={<RouteFallback />}><AdminComingSoonPage /></Suspense>} />
                  <Route path="/dashboard/schedule" element={<Suspense fallback={<RouteFallback />}><AdminComingSoonPage /></Suspense>} />
                  <Route path="/dashboard/users" element={<Suspense fallback={<RouteFallback />}><AdminComingSoonPage /></Suspense>} />
                  </Route>
                </Route>

              </Route>
            </Route>

          </Routes>
          </ScheduleClockProvider>
          </PageAccessProvider>
        </AuthProvider>
        <PwaInstallBanner />
        <CookieBanner />
        <CookiePreferencesModal />
      </BrowserRouter>
      </CookieConsentProvider>
    </ErrorBoundary>
  )
}

export default App


