// ActionsTrue26 — Worker หลัก: รับเฉพาะ /api/* ที่เหลือเป็นไฟล์หน้าเว็บใน public/
import { withStorage } from './kvstore.js';
import * as gd from './goodness.js';
import * as gt from './gate.js';
import * as st from './stats.js';
import { HttpError, json, scrub, setPepper } from './util.js';
import { run, one, schemaVersion } from './db.js';
import * as auth from './auth.js';
import * as admin from './admin.js';
import * as att from './attendance.js';
import * as sc from './school.js';
import * as md from './modules.js';
import * as gr from './grades.js';
import * as tte from './ttedit.js';
import * as web from './website.js';
import * as cms from './sitecms.js';
import * as chat from './chat.js';
import * as bk from './backup.js';
import * as ht from './heart.js';
import * as pp from './people.js';
import * as rq from './requests.js';
import * as ex from './extra.js';

const routes = [
  // สาธารณะ
  ['GET', '/api/setup/status', (c) => admin.setupStatus(c.env)],
  ['POST', '/api/setup/claim', (c) => admin.setupClaim(c.env, c.req)],
  ['POST', '/api/setup/recover', (c) => admin.adminRecover(c.env, c.req)],
  ['GET', '/api/admin/rules', (c) => admin.getRulesAdmin(c.env, c.user)],
  ['PUT', '/api/admin/rules', (c) => admin.putRulesAdmin(c.env, c.req, c.user)],
  ['POST', '/api/auth/login', (c) => auth.loginPassword(c.env, c.req)],
  ['POST', '/api/auth/logout', (c) => auth.logout(c.env, c.req)],
  ['GET', '/api/auth/invite-info', (c) => auth.inviteInfo(c.env, c.url)],
  ['POST', '/api/auth/accept-invite', (c) => auth.acceptInvite(c.env, c.req)],
  ['GET', '/api/auth/google/start', (c) => auth.googleStart(c.env, c.req)],
  ['GET', '/api/auth/google/callback', (c) => auth.googleCallback(c.env, c.req)],
  ['GET', '/api/settings', (c) => admin.getSettings(c.env, c.user).then((s) => json(s))],
  // ผู้ใช้ที่เข้าระบบแล้ว
  ['GET', '/api/me', (c) => att.me(c.env, c.user)],
  ['GET', '/api/classrooms', (c) => att.classrooms(c.env, c.user)],
  ['GET', '/api/attendance/sheet', (c) => att.sheet(c.env, c.url, c.user)],
  ['POST', '/api/attendance/ops', (c) => att.submitOps(c.env, c.req, c.user)],
  ['GET', '/api/attendance/week', (c) => att.myWeek(c.env, c.url, c.user)],
  ['GET', '/api/reports/daily', (c) => att.dailyReport(c.env, c.url, c.user)],
  ['POST', '/api/auth/password', (c) => auth.changePassword(c.env, c.req, c.user)],
  // ระบบรวม (v0.2)
  ['GET', '/api/home', (c) => sc.home(c.env, c.user)],
  ['PUT', '/api/students/me/profile', (c) => sc.updateOwnProfile(c.env, c.req, c.user)],
  ['GET', /^\/api\/students\/(\d+)\/summary$/, (c, m) => sc.studentSummary(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/students\/(\d+)\/guardian-invite$/, (c, m) => sc.guardianInvite(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/roster', (c) => sc.classroomRoster(c.env, c.url, c.user)],
  ['POST', '/api/student-logins', (c) => sc.createStudentLogins(c.env, c.req, c.user)],
  ['GET', '/api/timetable', (c) => sc.timetable(c.env, c.url, c.user)],
  ['POST', '/api/admin/import/timetable', (c) => sc.importTimetable(c.env, c.req, c.user)],
  ['GET', '/api/timetable/edit', (c) => tte.editData(c.env, c.user)],
  ['POST', '/api/timetable/entries', (c) => tte.saveEntry(c.env, c.req, c.user, 0)],
  ['PUT', /^\/api\/timetable\/entries\/(\d+)$/, (c, m) => tte.saveEntry(c.env, c.req, c.user, Number(m[1]))],
  ['DELETE', /^\/api\/timetable\/entries\/(\d+)$/, (c, m) => tte.deleteEntry(c.env, c.user, Number(m[1]))],
  ['POST', '/api/timetable/copy', (c) => tte.copyTerm(c.env, c.req, c.user)],
  ['GET', '/api/good/items', (c) => sc.goodItems(c.env, c.user)],
  ['GET', '/api/good/board', (c) => gd.board(c.env, c.url, c.user)],
  ['GET', '/api/good/history', (c) => gd.history(c.env, c.url, c.user)],
  ['GET', '/api/good/frequent', (c) => gd.frequent(c.env, c.user)],
  ['PUT', '/api/admin/good-items', (c) => sc.putGoodItems(c.env, c.req, c.user)],
  ['POST', '/api/good/give', (c) => sc.giveGood(c.env, c.req, c.user)],
  // ระบบที่ Actions เดิมเพิ่ม ธ.ค. 2569: ภารกิจครูพิเศษ ห้องสะอาด คุณลักษณะ 8 ประการ ภาคเรียนก่อน ยกเลิกเป็น 0 สถิติส่งข้อมูล เยี่ยมบ้าน
  ['GET', '/api/quest', (c) => ex.questWeek(c.env, c.user)],
  ['POST', '/api/clean/check', (c) => ex.cleanCheck(c.env, c.req, c.user)],
  ['GET', '/api/clean/today', (c) => ex.cleanToday(c.env, c.user)],
  ['POST', '/api/clean/request', (c) => ex.cleanRequest(c.env, c.req, c.user)],
  ['GET', '/api/clean/stats', (c) => ex.cleanStats(c.env, c.url, c.user)],
  ['GET', '/api/traits', (c) => ex.getTraits(c.env, c.url, c.user)],
  ['PUT', '/api/traits', (c) => ex.putTraits(c.env, c.req, c.user)],
  ['GET', '/api/traits/summary', (c) => ex.traitsSummary(c.env, c.user)],
  ['GET', '/api/traits/sgs.csv', (c) => ex.traitsCsv(c.env, c.url, c.user)],
  ['POST', /^\/api\/good\/(\d+)\/zero$/, (c, m) => ex.zeroGood(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/students/submit-stats', (c) => ex.submitStats(c.env, c.user)],
  ['PUT', /^\/api\/students\/(\d+)\/home$/, (c, m) => ex.setHomePlace(c.env, c.req, c.user, Number(m[1]))],
  ['DELETE', /^\/api\/students\/(\d+)\/home$/, (c, m) => ex.deleteHomePlace(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/students\/(\d+)\/visits$/, (c, m) => ex.addVisit(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/home-places', (c) => ex.roomPlaces(c.env, c.url, c.user)],
  ['GET', '/api/terms', (c) => ex.listTerms(c.env, c.user)],
  ['GET', '/api/history', (c) => ex.termHistory(c.env, c.url, c.user)],
  ['POST', /^\/api\/good\/(\d+)\/void$/, (c, m) => sc.voidGood(c.env, c.user, Number(m[1]))],
  ['GET', '/api/good/pending', (c) => sc.pendingGood(c.env, c.user)],
  ['POST', '/api/good/review', (c) => sc.reviewGood(c.env, c.req, c.user)],
  ['GET', '/api/gate/lookup', (c) => sc.gateLookup(c.env, c.url, c.user)],
  ['POST', '/api/gate/mark', (c) => sc.gateMark(c.env, c.req, c.user)],
  ['POST', /^\/api\/gate\/(\d+)\/undo$/, (c, m) => sc.gateUndo(c.env, c.user, Number(m[1]))],
  ['GET', '/api/gate/today', (c) => sc.gateToday(c.env, c.url, c.user)],
  ['GET', '/api/gate/init', (c) => gt.init(c.env, c.user)],
  ['GET', '/api/gate/day', (c) => gt.day(c.env, c.url, c.user)],
  ['POST', '/api/gate/save', (c) => gt.save(c.env, c.req, c.user)],
  ['GET', '/api/gate/summary', (c) => gt.summary(c.env, c.url, c.user)],
  ['GET', '/api/stats/overview', (c) => st.overview(c.env, c.url, c.user)],
  ['GET', '/api/stats/students', (c) => st.students(c.env, c.url, c.user)],
  ['GET', '/api/stats/range', (c) => st.rangeStats(c.env, c.url, c.user)],
  ['GET', '/api/stats/week', (c) => st.week(c.env, c.url, c.user)],
  ['GET', '/api/stats/teachers', (c) => st.teachers(c.env, c.url, c.user)],
  ['GET', '/api/stats/ms', (c) => st.msReport(c.env, c.url, c.user)],
  ['GET', '/api/stats/mine', (c) => st.mine(c.env, c.url, c.user)],
  ['GET', '/api/heart', (c) => ht.myHeart(c.env, c.url, c.user)],
  ['GET', '/api/heart/report', (c) => ht.heartReport(c.env, c.url, c.user)],
  ['GET', '/api/heart/school', (c) => ht.heartSchool(c.env, c.url, c.user)],
  ['POST', '/api/heart/cheer', (c) => ht.sendCheer(c.env, c.req, c.user)],
  ['PUT', '/api/heart/settings', (c) => ht.putHeartSettings(c.env, c.req, c.user)],
  ['GET', '/api/dashboard', (c) => sc.dashboard(c.env, c.url, c.user)],
  // ผู้ดูแล
  ['POST', '/api/setup/step', (c) => admin.setupStep(c.env, c.req, c.user)],
  ['PUT', '/api/admin/settings', (c) => admin.putSettings(c.env, c.req, c.user)],
  ['GET', '/api/admin/grades', (c) => admin.listGrades(c.env)],
  ['PUT', '/api/admin/grades', (c) => admin.putGrades(c.env, c.req, c.user)],
  ['GET', '/api/admin/terms', (c) => admin.listTerms(c.env)],
  ['PUT', '/api/admin/terms', (c) => admin.putTerm(c.env, c.req, c.user)],
  ['PUT', '/api/admin/classrooms', (c) => admin.putClassrooms(c.env, c.req, c.user)],
  ['POST', '/api/admin/import/students', (c) => admin.importStudents(c.env, c.req, c.user)],
  ['POST', '/api/admin/import/staff', (c) => admin.importStaff(c.env, c.req, c.user)],
  ['GET', '/api/admin/users', (c) => admin.listUsers(c.env, c.user)],
  ['POST', /^\/api\/admin\/users\/(\d+)\/invite$/, (c, m) => admin.reinvite(c.env, c.req, c.user, Number(m[1]))],
  ['PUT', /^\/api\/admin\/users\/(\d+)\/status$/, (c, m) => admin.setUserStatus(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/admin/attendance-codes', (c) => admin.listAttendanceCodes(c.env, c.user)],
  ['PUT', '/api/admin/attendance-codes', (c) => admin.putAttendanceCodes(c.env, c.req, c.user)],
  ['GET', '/api/admin/health', (c) => admin.health(c.env, c.user, c.url)],
  ['POST', '/api/admin/report', (c) => admin.sendReport(c.env, c.req, c.user)],
  // รุ่น 0.4: ลา/สอนแทน ใบลานักเรียน เคสวินัย ชุมนุม ข่าว ธนาคารขยะ ครูเข้าแถว ระบบเสริม
  ['GET', '/api/leave', (c) => md.listLeave(c.env, c.url, c.user)],
  ['POST', '/api/leave', (c) => md.createLeave(c.env, c.req, c.user)],
  ['POST', /^\/api\/leave\/(\d+)\/decide$/, (c, m) => md.decideLeave(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/leave\/(\d+)\/cancel$/, (c, m) => md.cancelLeave(c.env, c.user, Number(m[1]))],
  ['GET', /^\/api\/leave\/(\d+)\/cover$/, (c, m) => md.leaveCover(c.env, c.user, Number(m[1]))],
  ['POST', '/api/substitutions', (c) => md.assignSubstitute(c.env, c.req, c.user)],
  ['GET', '/api/substitutions/mine', (c) => md.mySubstitutions(c.env, c.url, c.user)],
  ['GET', '/api/substitutions/stats', (c) => md.substitutionStats(c.env, c.url, c.user)],
  ['POST', /^\/api\/substitutions\/(\d+)\/cancel$/, (c, m) => md.cancelSubstitution(c.env, c.user, Number(m[1]))],
  ['GET', '/api/periods/unchecked', (c) => md.uncheckedPeriods(c.env, c.url, c.user)],
  ['GET', '/api/student-leave', (c) => md.listStudentLeave(c.env, c.user)],
  ['POST', '/api/student-leave', (c) => md.createStudentLeave(c.env, c.req, c.user)],
  ['POST', /^\/api\/student-leave\/(\d+)\/decide$/, (c, m) => md.decideStudentLeave(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/discipline/cases', (c) => md.disciplineCases(c.env, c.url, c.user)],
  ['POST', /^\/api\/discipline\/cases\/(\d+)\/decide$/, (c, m) => md.decideCase(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/clubs', (c) => md.listClubs(c.env, c.user)],
  ['PUT', '/api/clubs', (c) => md.putClub(c.env, c.req, c.user)],
  ['POST', /^\/api\/clubs\/(\d+)\/join$/, (c, m) => md.joinClub(c.env, c.req, c.user, Number(m[1]))],
  ['GET', /^\/api\/clubs\/(\d+)\/roster$/, (c, m) => md.clubRoster(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/clubs\/(\d+)\/check$/, (c, m) => md.clubCheck(c.env, c.req, c.user, Number(m[1]))],
  ['DELETE', /^\/api\/clubs\/(\d+)\/sessions\/(\d+)$/, (c, m) => md.clubDelSession(c.env, c.user, Number(m[1]), Number(m[2]))],
  ['POST', /^\/api\/clubs\/(\d+)\/results$/, (c, m) => md.clubResults(c.env, c.req, c.user, Number(m[1]))],
  ['POST', '/api/clubs/move', (c) => md.requestClubMove(c.env, c.req, c.user)],
  ['POST', /^\/api\/clubs\/moves\/(\d+)\/decide$/, (c, m) => md.decideClubMove(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/news', (c) => md.listNews(c.env, c.url, c.user)],
  ['POST', '/api/news', (c) => md.postNews(c.env, c.req, c.user)],
  ['GET', /^\/api\/news\/(\d+)$/, (c, m) => md.readNews(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/news\/(\d+)\/ack$/, (c, m) => md.ackNews(c.env, c.user, Number(m[1]))],
  ['PUT', /^\/api\/news\/(\d+)$/, (c, m) => web.editNews(c.env, c.req, c.user, Number(m[1]))],
  ['DELETE', /^\/api\/news\/(\d+)$/, (c, m) => web.archiveNews(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/news\/(\d+)\/web$/, (c, m) => web.webDecide(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/web/queue', (c) => web.webQueue(c.env, c.user)],
  ['GET', '/api/web/settings', (c) => web.getWebsite(c.env, c.user)],
  ['POST', /^\/api\/web\/messages\/(\d+)$/, (c, m) => web.setMessage(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/admin/backup', (c) => bk.backupStatus(c.env, c.user)],
  ['POST', '/api/admin/backup/run', (c) => bk.backupNow(c.env, c.user)],
  ['PUT', '/api/admin/backup', (c) => bk.setBackupKeep(c.env, c.req, c.user)],
  ['GET', /^\/api\/admin\/backup\/files\/([\w.-]+)$/, (c, m) => bk.backupDownload(c.env, c.user, m[1])],
  ['GET', '/api/admin/export/school.xlsx', (c) => bk.exportXlsx(c.env, c.user)],
  ['GET', '/api/admin/export/table.csv', (c) => bk.exportCsv(c.env, c.user, c.url)],
  ['GET', '/api/chat/rooms', (c) => chat.listRooms(c.env, c.user)],
  ['POST', '/api/chat/rooms', (c) => chat.createRoom(c.env, c.req, c.user)],
  ['GET', '/api/chat/people', (c) => chat.people(c.env, c.user)],
  ['GET', /^\/api\/chat\/rooms\/(\d+)\/messages$/, (c, m) => chat.messages(c.env, c.user, Number(m[1]), c.url)],
  ['POST', /^\/api\/chat\/rooms\/(\d+)\/messages$/, (c, m) => chat.send(c.env, c.req, c.user, Number(m[1]))],
  ['PUT', /^\/api\/chat\/rooms\/(\d+)$/, (c, m) => chat.updateRoom(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/chat\/rooms\/(\d+)\/leave$/, (c, m) => chat.leaveRoom(c.env, c.user, Number(m[1]))],
  ['DELETE', /^\/api\/chat\/messages\/(\d+)$/, (c, m) => chat.removeMessage(c.env, c.user, Number(m[1]))],
  ['GET', '/api/notifications', (c) => md.myNotifications(c.env, c.user)],
  ['POST', '/api/notifications/read', (c) => md.readNotifications(c.env, c.req, c.user)],
  // ขอออกนอกโรงเรียน (นักเรียน/ผู้ปกครองขอ ครูที่ปรึกษาอนุมัติ ประตูบันทึกออก-กลับ)
  ['GET', '/api/exit', (c) => rq.listExit(c.env, c.url, c.user)],
  ['POST', '/api/exit', (c) => rq.createExit(c.env, c.req, c.user)],
  ['POST', /^\/api\/exit\/(\d+)\/decide$/, (c, m) => rq.decideStudentLeave(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/exit\/(\d+)\/gate$/, (c, m) => rq.gateExit(c.env, c.req, c.user, Number(m[1]))],
  // จองหน้าเสาธง
  ['GET', '/api/flag', (c) => rq.listFlag(c.env, c.url, c.user)],
  ['POST', '/api/flag', (c) => rq.bookFlag(c.env, c.req, c.user)],
  ['POST', /^\/api\/flag\/(\d+)\/decide$/, (c, m) => rq.decideFlag(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/flag\/(\d+)\/cancel$/, (c, m) => rq.cancelFlag(c.env, c.user, Number(m[1]))],
  // คำสั่งไปราชการ
  ['GET', '/api/travel', (c) => rq.listTravel(c.env, c.url, c.user)],
  ['POST', '/api/travel', (c) => rq.saveTravel(c.env, c.req, c.user)],
  ['GET', /^\/api\/travel\/(\d+)$/, (c, m) => rq.travelDetail(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/travel\/(\d+)\/cancel$/, (c, m) => rq.cancelTravel(c.env, c.user, Number(m[1]))],
  ['POST', '/api/waste/handover', (c) => md.wasteHandover(c.env, c.req, c.user)],
  // งานบุคคล + ปฏิทินผู้บริหาร
  ['GET', '/api/hr/staff', (c) => pp.hrStaff(c.env, c.url, c.user)],
  ['PUT', /^\/api\/hr\/staff\/(\d+)$/, (c, m) => pp.hrSave(c.env, c.req, c.user, Number(m[1]))],
  ['PUT', '/api/hr/groups', (c) => pp.putGroups(c.env, c.req, c.user)],
  ['POST', '/api/hr/late', (c) => pp.hrLate(c.env, c.req, c.user)],
  ['GET', '/api/hr/summary', (c) => pp.hrSummary(c.env, c.url, c.user)],
  ['GET', '/api/exec-calendar', (c) => pp.execCalendar(c.env, c.url, c.user)],
  ['PUT', '/api/exec-calendar', (c) => pp.putExecCalendar(c.env, c.req, c.user)],
  // งานทะเบียน + DMC + ดูแลนักเรียน + รูป + QR
  ['GET', '/api/registrar/students', (c) => pp.registrarStudents(c.env, c.url, c.user)],
  ['POST', /^\/api\/registrar\/students\/(\d+)\/status$/, (c, m) => pp.setStudentStatus(c.env, c.req, c.user, Number(m[1]))],
  ['POST', '/api/registrar/dmc', (c) => pp.importDmc(c.env, c.req, c.user)],
  ['GET', '/api/dmc/summary', (c) => pp.dmcSummary(c.env, c.user)],
  ['GET', /^\/api\/students\/(\d+)\/dmc$/, (c, m) => pp.studentDmc(c.env, c.user, Number(m[1]))],
  ['GET', /^\/api\/students\/(\d+)\/notes$/, (c, m) => pp.studentNotes(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/students\/(\d+)\/notes$/, (c, m) => pp.addStudentNote(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/student-notes\/(\d+)\/close$/, (c, m) => pp.closeStudentNote(c.env, c.user, Number(m[1]))],
  ['POST', /^\/api\/students\/(\d+)\/photo$/, (c, m) => pp.uploadStudentPhoto(c.env, c.req, c.user, Number(m[1]))],
  ['GET', /^\/api\/students\/(\d+)\/photo$/, (c, m) => pp.studentPhoto(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/students\/(\d+)\/photo\/approve$/, (c, m) => pp.approvePhoto(c.env, c.user, Number(m[1]))],
  ['GET', /^\/api\/students\/(\d+)\/qr$/, (c, m) => pp.myQr(c.env, c.user, Number(m[1]))],
  ['GET', '/api/students/lookup', (c) => pp.lookupStudent(c.env, c.url, c.user)],
  // เช็คแต่งกาย · เวรสภานักเรียน · ขอบคุณครู
  ['GET', '/api/dress/init', (c) => pp.dressInit(c.env, c.user)],
  ['POST', '/api/dress/save', (c) => pp.dressSave(c.env, c.req, c.user)],
  ['GET', '/api/gate/council', (c) => pp.getCouncil(c.env, c.user)],
  ['PUT', '/api/gate/council', (c) => pp.putCouncil(c.env, c.req, c.user)],
  ['GET', '/api/thanks/teachers', (c) => pp.myTeachers(c.env, c.user)],
  ['POST', '/api/thanks', (c) => pp.thankTeacher(c.env, c.req, c.user)],
  ['GET', '/api/waste/items', (c) => md.wasteItems(c.env, c.user)],
  ['POST', '/api/waste/deposit', (c) => md.wasteDeposit(c.env, c.req, c.user)],
  ['POST', /^\/api\/waste\/(\d+)\/confirm$/, (c, m) => md.confirmWaste(c.env, c.user, Number(m[1]), true)],
  ['POST', /^\/api\/waste\/(\d+)\/reject$/, (c, m) => md.confirmWaste(c.env, c.user, Number(m[1]), false)],
  ['GET', '/api/waste/summary', (c) => md.wasteSummary(c.env, c.user)],
  ['GET', '/api/staff-attendance', (c) => md.staffAttendanceDay(c.env, c.url, c.user)],
  ['POST', '/api/staff-attendance', (c) => md.saveStaffAttendance(c.env, c.req, c.user)],
  ['POST', '/api/admin/addons', (c) => md.installAddon(c.env, c.req, c.user)],
  ['POST', /^\/api\/admin\/addons\/([a-z0-9_-]+)\/disable$/, (c, m) => md.disableAddon(c.env, c.user, m[1])],
  ['GET', /^\/api\/addons\/([a-z0-9_-]+)\/staff$/, (c, m) => md.staffAddon(c.env, c.user, m[1])],
  ['GET', /^\/api\/addons\/([a-z0-9_-]+)\/ticket$/, (c, m) => md.addonTicket(c.env, c.req, c.user, m[1])],
  ['POST', /^\/api\/addons\/([a-z0-9_-]+)\/consent$/, (c, m) => md.setConsent(c.env, c.req, c.user, m[1])],
  ['GET', /^\/api\/addons\/([a-z0-9_-]+)\/link$/, (c, m) => md.addonLink(c.env, c.user, m[1])],
  ['GET', /^\/api\/addons\/([a-z0-9_-]+)\/status$/, (c, m) => md.addonStatus(c.env, c.user, m[1])],
  ['GET', '/api/staff', (c) => md.staffDirectory(c.env, c.user)],
  ['GET', '/api/grades/courses', (c) => gr.listCourses(c.env, c.url, c.user)],
  ['GET', /^\/api\/grades\/courses\/(\d+)$/, (c, m) => gr.getCourse(c.env, c.user, Number(m[1]))],
  ['PUT', /^\/api\/grades\/courses\/(\d+)\/setup$/, (c, m) => gr.setupCourse(c.env, c.req, c.user, Number(m[1]))],
  ['PUT', /^\/api\/grades\/courses\/(\d+)\/scores$/, (c, m) => gr.saveScores(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/grades\/courses\/(\d+)\/submit$/, (c, m) => gr.submitCourse(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/grades\/courses\/(\d+)\/review$/, (c, m) => gr.reviewCourse(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/grades\/courses\/(\d+)\/fix$/, (c, m) => gr.requestFix(c.env, c.req, c.user, Number(m[1]))],
  ['POST', /^\/api\/grades\/courses\/(\d+)\/fix-review$/, (c, m) => gr.reviewFix(c.env, c.req, c.user, Number(m[1]))],
  ['GET', '/api/grades/sgs.xlsx', (c) => gr.exportSgs(c.env, c.url, c.user)],
  ['GET', '/api/grades/my', (c) => gr.myGrades(c.env, c.user)],
  ['GET', '/api/grades/class', (c) => gr.classSummary(c.env, c.url, c.user)],
  ['GET', /^\/api\/addons\/([a-z0-9_-]+)\/report$/, (c, m) => md.addonReport(c.env, c.user, m[1])],
];

// ไม่ต้องเข้าระบบ และไม่ใช้คุกกี้ (จอ TV / เว็บโรงเรียน / ระบบเสริมส่งเหตุการณ์มา)
const publicRoutes = [
  ['GET', '/api/health', (c) => health(c.env)],
  ['GET', '/api/public/board', (c) => md.publicBoard(c.env)],
  ['GET', '/api/public/news', (c) => md.publicNews(c.env)],
  // เว็บไซต์โรงเรียนแบบต้นฉบับ: คำสั่งชื่อเดียวกับ google.script.run เดิม (คำสั่งแก้เว็บตรวจสิทธิ์จากคุกกี้เข้าระบบในตัว)
  ['POST', /^\/api\/site\/rpc\/([A-Za-z]+)$/, (c, m) => cms.rpc(c.env, c.req, c.url, m[1])],
  ['GET', /^\/api\/site\/file\/(site\/[A-Za-z0-9.-]+)$/, (c, m) => cms.serveFile(c.env, m[1])],
  ['POST', /^\/api\/addons\/([a-z0-9_-]+)\/events$/, (c, m) => md.inboundEvent(c.env, c.req, m[1])],
];

// ตรวจสุขภาพระบบ (ไม่ต้องเข้าระบบ ไม่บอกข้อมูลโรงเรียน) ใช้กับบริการเฝ้าระวังภายนอกได้
async function health(env) {
  const t = Date.now();
  try {
    await one(env.DB, 'SELECT 1 AS ok');
    return json({ ok: true, version: env.APP_VERSION || null, schema: await schemaVersion(env.DB), db_ms: Date.now() - t }, 200, { 'cache-control': 'no-store' });
  } catch {
    return json({ ok: false, db_ms: Date.now() - t }, 503, { 'cache-control': 'no-store' });
  }
}

// ล้างข้อมูลหมดอายุทุกคืน กันตารางโตเรื่อย ๆ
export async function cleanup(db) {
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE datetime(expires_at) < datetime('now')"),
    db.prepare("DELETE FROM login_attempts WHERE at < datetime('now', '-1 day')"),
    db.prepare("DELETE FROM applied_ops WHERE applied_at < datetime('now', '-30 days')"),
    db.prepare("DELETE FROM error_log WHERE at < datetime('now', '-90 days')"),
  ]);
}

// นักเรียนที่ยังใช้รหัสเริ่มต้น ใช้ได้เฉพาะเส้นทางนี้จนกว่าจะเปลี่ยนรหัส
const MUST_CHANGE_OK = new Set(['/api/me', '/api/auth/password', '/api/auth/logout', '/api/settings', '/api/setup/status']);

// การเปลี่ยนแปลงข้อมูลทุกครั้งต้องมี header นี้ (กัน CSRF: ฟอร์มจากเว็บอื่นส่ง header นี้ไม่ได้)
const CSRF_HEADER = 'x-at26';

async function handle(req, env) {
  setPepper(env.APP_SECRET);
  const url = new URL(req.url);
  if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

  for (const [method, path, fn] of publicRoutes) {
    if (method !== req.method) continue;
    const m = typeof path === 'string' ? (path === url.pathname ? [] : null) : url.pathname.match(path);
    if (m) return fn({ env, req, url }, m);
  }

  if (!['GET', 'HEAD'].includes(req.method) && req.headers.get(CSRF_HEADER) !== '1') {
    throw new HttpError(403, 'คำขอไม่ถูกต้อง');
  }

  for (const [method, path, fn] of routes) {
    if (method !== req.method) continue;
    const m = typeof path === 'string' ? (path === url.pathname ? [] : null) : url.pathname.match(path);
    if (!m) continue;
    const user = await auth.currentUser(env, req);
    // สภานักเรียนที่มีเวรวันนี้ ใช้หน้าประตู (เช็คสาย/กักแถว) ได้เฉพาะวันนี้
    if (user && user.kind === 'student' && url.pathname.startsWith('/api/gate/') && url.pathname !== '/api/gate/council' && (await pp.councilToday(env.DB, user))) user.roles = [...user.roles, 'gate'];
    if (user && user.must_change && !MUST_CHANGE_OK.has(url.pathname)) throw new HttpError(403, 'กรุณาเปลี่ยนรหัสผ่านเริ่มต้นก่อนใช้งาน', { code: 'must_change' });
    return fn({ env, req, url, user }, m);
  }
  throw new HttpError(404, 'ไม่พบ API นี้');
}

export default {
  async fetch(req, env, ctx) {
    env = withStorage(env);
    try {
      return await handle(req, env);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      // ถ้าโครงฐานข้อมูลยังไม่ถูกสร้าง (migration ยังไม่รัน) แจ้งชัด ๆ แทนการพัง (ไม่ต้องถามฐานข้อมูลก่อนทุกคำขอ)
      // แผนฟรีของ Cloudflare: ฐานข้อมูลใช้โควตาอ่าน/เขียนรายวันหมด (รีเซ็ตเที่ยงคืน UTC = 07:00 น. เวลาไทย)
      if (/exceeded D1|free tier daily row|daily row (read|write) limit/i.test(String(e && e.message))) {
        return json({ error: 'ระบบใช้โควตาฐานข้อมูลฟรีของวันนี้หมดแล้ว ใช้ได้อีกครั้งหลัง 07:00 น. (เวลาประเทศไทย)', code: 'D1_DAILY_LIMIT' }, 503, { 'retry-after': '3600' });
      }
      if (/no such (table|column)/i.test(String(e && e.message))) {
        return json({ error: 'ฐานข้อมูลยังไม่พร้อม: ระบบกำลังติดตั้งหรืออัปเดต ลองใหม่ใน 1-2 นาที' }, 503);
      }
      const route = new URL(req.url).pathname;
      console.error(route, e);
      ctx.waitUntil(
        run(env.DB, 'INSERT INTO error_log (route, message) VALUES (?, ?)', route, scrub(e && e.message)).catch(() => {}),
      );
      return json({ error: 'ระบบขัดข้อง ลองใหม่อีกครั้ง หากยังเป็นอยู่ให้แจ้งผู้ดูแล' }, 500);
    }
  },
  // งานตามเวลา (ตั้งใน wrangler: triggers.crons) — สำรองฐานข้อมูลทุกคืนลง R2 ถ้าผูก BACKUP ไว้
  async scheduled(event, env, ctx) {
    env = withStorage(env);
    setPepper(env.APP_SECRET);
    const logErr = (route) => (e) => run(env.DB, 'INSERT INTO error_log (route, message) VALUES (?, ?)', route, scrub(e && e.message)).catch(() => {});
    ctx.waitUntil(
      bk.runBackup(env).catch(logErr('cron:backup'))
        .then(() => cleanup(env.DB)).catch(logErr('cron:cleanup'))
        .then(() => pp.hrNightly(env.DB)).catch(logErr('cron:hr'))
        .then(() => rq.flagReminders(env.DB)).catch(logErr('cron:flag'))
        .then(() => pp.weeklyNudge(env.DB)).catch(logErr('cron:nudge'))
        .then(() => ex.ensureUpgrades(env.DB)).catch(logErr('cron:upgrade'))
        .then(() => ex.attCountsNightly(env.DB)).catch(logErr('cron:att-counts'))
        .then(() => ex.pickQuestWeek(env.DB)).catch(logErr('cron:quest'))
        .then(() => ex.cleanWeekWinner(env.DB)).catch(logErr('cron:clean-week'))
        .then(() => ex.cleanAlerts(env.DB)).catch(logErr('cron:clean-alert'))
        .then(() => admin.checkRelease(env)).catch(logErr('cron:release')),
    );
  },
};
