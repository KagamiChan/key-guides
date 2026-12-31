import Lean.Util.CollectAxioms
import Lean.Elab.Command
import Lean.Compiler.CSimpAttr
import Lean.Compiler.ExternAttr
import Lean.Compiler.ImplementedByAttr
import Lean.DeclarationRange
import VerifyMain
import KeyGuides.Published
import Checks.Regression

open Lean Elab Command

set_option autoImplicit false
set_option warningAsError true

-- Lean 4.16 emits unsafe specializations, lifted lambdas and compiler IR,
-- plus partial workers for total recursion. Never exempt a source declaration.
private def compilerArtifact (env : Environment) (info : ConstantInfo) : Bool := Id.run do
  if declRangeExt.contains env info.name then return false
  if info.isPartial then
    let some parent := Compiler.isUnsafeRecName? info.name | return false
    return (env.find? parent).any fun decl => (decl matches .defnInfo _) && !decl.isPartial && !decl.isUnsafe
  let .str _ suffix := info.name | return false
  return info.isUnsafe && (suffix == "_cstage1" || suffix == "_cstage2" ||
    ["_spec_", "_elambda_"].any fun p => suffix.startsWith p && (suffix.drop p.length).toNat?.isSome)

run_cmd do
  -- Each executable defines 'main', so they cannot share an environment.
  let tests ← importModules #[{ module := `VerifyTestsMain }] {}
  let published ← importModules #[{ module := `PublishedMain }] {}
  let envs := #[← getEnv, tests, published]
  let allowed := #[``propext,``Classical.choice,``Quot.sound]
  -- Require these slice proofs to remain theorem roots in the module audit.
  let mut required := [
    ``KeyGuides.Replay.cover_sound, ``KeyGuides.Replay.RawReach.lower,
    ``KeyGuides.Condition.complete_sound, ``KeyGuides.Condition.partitions_sound,
    ``KeyGuides.Condition.phaseArm_sound, ``KeyGuides.Condition.answers_sound,
    ``KeyGuides.Condition.derive_sound, ``KeyGuides.Display.resolve_sound,
    ``KeyGuides.Display.normalize_sound, ``KeyGuides.Display.display_first_iff,
    ``KeyGuides.Display.pathCheck_sound, ``KeyGuides.Display.derive_sound, ``KeyGuides.Display.audit_sound,
    ``KeyGuides.Gallery.expand_sound, ``KeyGuides.Gallery.missing_sound,
    ``KeyGuides.Gallery.check_sound, ``KeyGuides.Verify.facts_sound, ``KeyGuides.Verify.verify_sound,
    ``KeyGuides.Erasure.bisimulation, ``KeyGuides.Erasure.exitFrame,
    ``KeyGuides.Erasure.partition_exact, ``KeyGuides.Erasure.aligned_sound,
    ``KeyGuides.Erasure.trace_bisimulation,
    ``KeyGuides.Kanon.Score.conservation, ``KeyGuides.Kanon.Score.settled,
    ``KeyGuides.Kanon.Score.boundary, ``KeyGuides.Kanon.Score.caller_return,
    ``KeyGuides.Kanon.Score.sharp, ``KeyGuides.Kanon.Score.caller_exact, ``KeyGuides.Kanon.Score.history_of_reachable,
    ``KeyGuides.Kanon.award_bound, ``KeyGuides.Kanon.quiet_flags,
    ``KeyGuides.Kanon.Closure.episode_iff, ``KeyGuides.Kanon.Closure.valid_append,
    ``KeyGuides.Kanon.Closure.sound, ``KeyGuides.Kanon.Closure.sequence_iff,
    ``KeyGuides.Kanon.Closure.titles_iff, ``KeyGuides.Kanon.Closure.minimum_exact,
    ``KeyGuides.Kanon.Closure.single_exact, ``KeyGuides.Kanon.Closure.all_exact,
    ``KeyGuides.Episode.vm_exact, ``KeyGuides.Episode.vm_prefix,
    ``KeyGuides.Kanon.joins_sound, ``KeyGuides.Condition.counter_history,
    ``KeyGuides.Monitor.checkAll_sound, ``KeyGuides.Condition.checkRoots_sound,
    ``KeyGuides.Condition.counter_arm, ``KeyGuides.Condition.basis_iff_arm,
    ``KeyGuides.Condition.Separator.no_flip,
    ``KeyGuides.Condition.independent_causal, ``KeyGuides.Monitor.Table.member,
    ``KeyGuides.Variants.hasPair_iff, ``KeyGuides.Variants.different,
    ``KeyGuides.Variants.collapse_difference, ``KeyGuides.Variants.restore_iff,
    ``KeyGuides.Variants.air_variant, ``KeyGuides.Variants.moji_clear,
    ``KeyGuides.Variants.moji_variant, ``KeyGuides.Variants.moji_frame, ``KeyGuides.Variants.changed,
    ``KeyGuides.Display.collapse_sound, ``KeyGuides.SkipCauses.entrance_sufficient,
    ``KeyGuides.SkipCauses.entrance_sufficient_mask,
    ``KeyGuides.SkipCauses.Entry.exact, ``KeyGuides.SkipCauses.Entry.vm_exact,
    ``KeyGuides.SkipCauses.destination_reachable,
    ``KeyGuides.SkipCauses.gate_sufficient, ``KeyGuides.SkipCauses.first_entrance,
    ``KeyGuides.SkipCauses.entrance_not_sufficient, ``KeyGuides.SkipCauses.necessary, ``KeyGuides.SkipCauses.entrance,
    ``KeyGuides.Unlock.air_later_priority, ``KeyGuides.Unlock.first_sky_iff,
    ``KeyGuides.Unlock.air_ignores_12083, ``KeyGuides.Persistence.merge_preserves,
    ``KeyGuides.Persistence.merge_after_clear_iff,
    ``KeyGuides.Persistence.marker_on_all_paths, ``KeyGuides.Persistence.clear_write,
    ``KeyGuides.Persistence.SystemBank.load_orders, ``KeyGuides.Persistence.SystemBank.unflushed_lost,
    ``KeyGuides.Persistence.SystemBank.flushed_survives, ``KeyGuides.Persistence.SystemBank.flushed_clear,
    ``KeyGuides.Persistence.reload_preserves, ``KeyGuides.Unlock.air_gallery_four_iff,
    ``KeyGuides.Unlock.air_gallery_ignores_chapters,
    ``KeyGuides.Gallery.witnessedTasks_iff, ``KeyGuides.Gallery.task_reachable_fetch,
    ``KeyGuides.Gallery.zero_missing_iff, ``KeyGuides.Gallery.air_request_iff,
    ``KeyGuides.Gallery.request_iff, ``KeyGuides.Persistence.Opcode.projected,
    ``KeyGuides.Persistence.Opcode.separate, ``KeyGuides.Persistence.Opcode.AIR.projected,
    ``KeyGuides.Persistence.Opcode.Kanon.projected, ``KeyGuides.Persistence.Opcode.rejectAlias,
    ``KeyGuides.Unlock.debug_cycle, ``KeyGuides.Unlock.ordinary_zero,
    ``KeyGuides.Unlock.ordinary_prefix, ``KeyGuides.Unlock.Witness.admitted,
    ``KeyGuides.Gallery.cg995_spec, ``KeyGuides.Gallery.writesTarget_iff,
    ``KeyGuides.Gallery.callback995_excluded, ``KeyGuides.Gallery.callbackKanon_excluded,
    ``KeyGuides.Persistence.bounded, ``KeyGuides.Persistence.prefix_bound,
    ``KeyGuides.Persistence.arbitrary_callback, ``KeyGuides.Persistence.no_fixed_retry,
    ``KeyGuides.Admission.prefix_exact, ``KeyGuides.Admission.count_eq, ``KeyGuides.Admission.choice_eq,
    ``KeyGuides.AchievementProtocol.callback_ready, ``KeyGuides.AchievementProtocol.repeat_trace,
    ``KeyGuides.AchievementProtocol.missing_output, ``KeyGuides.AchievementProtocol.scan_all,
    ``KeyGuides.AchievementProtocol.scan_full,
    ``KeyGuides.AchievementProtocol.first_false,
    ``KeyGuides.AchievementProtocol.byte_exact,
    ``KeyGuides.AchievementProtocol.ready_trace,
    ``KeyGuides.AchievementProtocol.unready,
    ``KeyGuides.AchievementProtocol.completion_iff,
    ``KeyGuides.AchievementProtocol.accepted_run,
    ``KeyGuides.AchievementProtocol.rejected_run,
    ``KeyGuides.AchievementProtocol.story_visit,
    ``KeyGuides.AchievementProtocol.inventory_run,
    ``KeyGuides.JointCollections.Trace.sound, ``KeyGuides.JointCollections.collect_exact,
    ``KeyGuides.JointCollections.Leg.sound, ``KeyGuides.JointCollections.Journey.sound,
    ``KeyGuides.JointCollections.locked, ``KeyGuides.JointCollections.Journey.summer,
    ``KeyGuides.JointCollections.Journey.kanon, ``KeyGuides.JointCollections.Journey.title_kept,
    ``KeyGuides.DebugAccess.key_exact, ``KeyGuides.DebugAccess.ordinary_zero,
    ``KeyGuides.DebugAccess.consumer_cases, ``KeyGuides.DebugAccess.flag_exit,
    ``KeyGuides.DebugAccess.distinguish, ``KeyGuides.DebugAccess.cancel,
    ``KeyGuides.DebugAccess.effects, ``KeyGuides.DebugAccess.coverage,
    ``KeyGuides.Eligibility.percentage_exact, ``KeyGuides.Eligibility.full_exact,
    ``KeyGuides.Eligibility.fixed_exact, ``KeyGuides.Eligibility.gallery_exact,
    ``KeyGuides.Eligibility.active_total,
    ``KeyGuides.Eligibility.music_exact, ``KeyGuides.Eligibility.build_tracks,
    ``KeyGuides.Eligibility.music_bridge, ``KeyGuides.Eligibility.omitted_track,
    ``KeyGuides.DirectCollections.write_exact, ``KeyGuides.DirectCollections.index_iff,
    ``KeyGuides.DirectCollections.display_exact, ``KeyGuides.DirectCollections.play_exact,
    ``KeyGuides.DirectCollections.title_exact, ``KeyGuides.DirectCollections.coverage,
    ``KeyGuides.Admission.gallery_eq, ``KeyGuides.Admission.dispatch,
    ``KeyGuides.Admission.gallery, ``KeyGuides.Admission.pages,
    ``KeyGuides.Admission.permits, ``KeyGuides.Admission.independent,
    ``KeyGuides.Admission.classify, ``KeyGuides.Admission.bindings, ``KeyGuides.Admission.correspondence,
    ``KeyGuides.Callbacks.reset_inventory,
    ``KeyGuides.Callbacks.exact_arms, ``KeyGuides.Callbacks.forced, ``KeyGuides.Callbacks.both,
    ``KeyGuides.Callbacks.vm_arm, ``KeyGuides.Callbacks.compatible, ``KeyGuides.Callbacks.classify,
    ``KeyGuides.Persistence.callback_join, ``KeyGuides.Persistence.ordinary_reads,
    ``KeyGuides.ExitOperands.inventory, ``KeyGuides.ExitOperands.effects, ``KeyGuides.ExitOperands.paths, ``KeyGuides.ExitOperands.title,
    ``KeyGuides.SecondaryFlags.admission, ``KeyGuides.SecondaryFlags.packing,
    ``KeyGuides.SecondaryFlags.frame, ``KeyGuides.SecondaryFlags.episodes,
    ``KeyGuides.SecondaryFlags.lifetime, ``KeyGuides.SecondaryFlags.independent,
    ``KeyGuides.SecondaryFlags.transition_exact, ``KeyGuides.SecondaryFlags.requests_exact,
    ``KeyGuides.SecondaryFlags.resource_exact, ``KeyGuides.SecondaryFlags.static_fields,
    ``KeyGuides.SecondaryFlags.priority, ``KeyGuides.SecondaryFlags.presentation,
    ``KeyGuides.Reset.layout_exact, ``KeyGuides.Reset.reset_exact,
    ``KeyGuides.Reset.projection, ``KeyGuides.Reset.correspondence,
    ``KeyGuides.Reset.legal_return, ``KeyGuides.Reset.no_bypass, ``KeyGuides.Reset.read_only,
    ``KeyGuides.Reset.summer_return, ``KeyGuides.Reset.summer_window,
    ``KeyGuides.Reset.atomic, ``KeyGuides.Reset.end_roll,
    ``KeyGuides.TaskLifecycle.auxiliary_exclusions,
    ``KeyGuides.TaskLifecycle.pending, ``KeyGuides.TaskLifecycle.drains,
    ``KeyGuides.TaskLifecycle.dispatch_retry,
    ``KeyGuides.TaskLifecycle.dispatch_start,
    ``KeyGuides.TaskLifecycle.dispatch_occupied,
    ``KeyGuides.TaskLifecycle.cursor,
    ``KeyGuides.TaskLifecycle.callback_iff,
    ``KeyGuides.TaskLifecycle.air_cancel,
    ``KeyGuides.TaskLifecycle.terminal_store,
    ``KeyGuides.TaskLifecycle.kanon_delay,
    ``KeyGuides.TaskLifecycle.worker_loop, ``KeyGuides.TaskLifecycle.worker_classes,
    ``KeyGuides.TaskLifecycle.busy,
    ``KeyGuides.TaskLifecycle.returns,
    ``KeyGuides.TaskLifecycle.scroll_modes,
    ``KeyGuides.TaskLifecycle.exclusion,
    ``KeyGuides.TaskLifecycle.cancellation,
    ``KeyGuides.TaskLifecycle.signed_exit,
    ``KeyGuides.TaskLifecycle.progress900,
    ``KeyGuides.TaskLifecycle.kanon_modes,
    ``KeyGuides.TaskLifecycle.frame,
    ``KeyGuides.TaskLifecycle.schedule,
    ``KeyGuides.TaskOutcomes.cg_exact,
    ``KeyGuides.TaskOutcomes.music_exact,
    ``KeyGuides.TaskOutcomes.indexed_frame, ``KeyGuides.TaskOutcomes.indexed,
    ``KeyGuides.TaskOutcomes.terminal,
    ``KeyGuides.TaskOutcomes.order995,
    ``KeyGuides.TaskOutcomes.orderKanon,
    ``KeyGuides.TaskOutcomes.reached995,
    ``KeyGuides.TaskOutcomes.scroll_path,
    ``KeyGuides.TaskOutcomes.roll900,
    ``KeyGuides.TaskOutcomes.roll995,
    ``KeyGuides.TaskOutcomes.rollKanon,
    ``KeyGuides.TaskOutcomes.suffix,
    ``KeyGuides.TaskOutcomes.windows,
    ``KeyGuides.TaskOutcomes.frame,
    ``KeyGuides.TaskOutcomes.seen420,
    ``KeyGuides.TaskOutcomes.contracts,
    ``KeyGuides.Persistence.Retry.reset_excluded,
    ``KeyGuides.Persistence.Retry.vm_total,
    ``KeyGuides.Persistence.Retry.progress,
    ``KeyGuides.Persistence.Retry.stalls,
    ``KeyGuides.Persistence.Retry.counter_stalls,
    ``KeyGuides.Persistence.Retry.display_stalls,
    ``KeyGuides.Persistence.Retry.task_stalls,
    ``KeyGuides.Persistence.Retry.conditional, ``KeyGuides.Gallery.callback900_excluded,
    ``KeyGuides.Persistence.Opaque.control, ``KeyGuides.Persistence.Opaque.indexed_frame,
    ``KeyGuides.Persistence.Opaque.support, ``KeyGuides.Persistence.Opaque.single,
    ``KeyGuides.Persistence.Opaque.multi,
    ``KeyGuides.Persistence.Opaque.isolated, ``KeyGuides.Persistence.Opaque.refresh,
    ``KeyGuides.Persistence.Opaque.loop_vs_refresh, ``KeyGuides.Persistence.Opaque.shared_setter,
    ``KeyGuides.Sibling.before_overlap, ``KeyGuides.Sibling.exact_anchor,
    ``KeyGuides.Sibling.message_prefix_sound,
    ``KeyGuides.Sibling.sibling_message_span, ``KeyGuides.Sibling.difference_sound,
    ``KeyGuides.Persistence.Journal.durable, ``KeyGuides.Unlock.MultiRun.latest,
    ``KeyGuides.AirFrame.frame, ``KeyGuides.AirCompletion.bird_strategy,
    ``KeyGuides.AirCompletion.exact_title, ``KeyGuides.AirCompletion.replacement,
    ``KeyGuides.AirCompletion.late, ``KeyGuides.AirCompletion.admitted_walk,
    ``KeyGuides.AirCompletion.optimal, ``KeyGuides.AirCompletion.complete,
    ``KeyGuides.Unlock.MultiRun.latest_restart, ``KeyGuides.Unlock.MultiRun.clear_value,
    ``KeyGuides.Unlock.MultiRun.clear_writes, ``KeyGuides.Unlock.MultiRun.flushed_monotone,
    ``KeyGuides.Unlock.MultiRun.admitted_clear, ``KeyGuides.Unlock.MultiRun.queries,
    ``KeyGuides.Unlock.MultiRun.reset_clear, ``KeyGuides.Unlock.MultiRun.lockstep,
    ``KeyGuides.Unlock.MultiRun.air_view, ``KeyGuides.Unlock.MultiRun.admitted_queries,
    ``KeyGuides.Unlock.MultiRun.admitted_restart, ``KeyGuides.Recovery.invalid_iff,
    ``KeyGuides.Saves.outcome_sound, ``KeyGuides.Saves.exclusion, ``KeyGuides.Saves.outcome_excluded,
    ``KeyGuides.Event.excluded_answer,
    ``KeyGuides.Joint.linked_exact, ``KeyGuides.Joint.vm_exact,
    ``KeyGuides.Joint.joint_iff, ``KeyGuides.Joint.bird_history,
    ``KeyGuides.Joint.strict_order, ``KeyGuides.Joint.Report.diagram_exact,
    ``KeyGuides.Joint.Report.count_exact, ``KeyGuides.Joint.Report.containing_exact,
    ``KeyGuides.Joint.Report.live_exact, ``KeyGuides.Joint.Report.co_exact,
    ``KeyGuides.Joint.physical, ``KeyGuides.Joint.pair_iff,
    ``KeyGuides.Recovery.quantify_iff, ``Checks.reject_stutter, ``Checks.reject_artificial_bird]
  let mut count := 0
  let mut dependencies : NameSet := {}
  for file in ← System.FilePath.walkDir "." (fun dir => pure (dir.fileName != some ".lake")) do
    if file.extension != some "lean" then continue
    let mod := (file.withExtension "").components.tail.foldl Name.str .anonymous
    if mod == `Axioms then continue
    let some env := envs.find? (fun e => (e.getModuleIdx? mod).isSome) |
      logError m!"Missing audited module {mod}"
      continue
    let idx := (env.getModuleIdx? mod).get!
    let mut state : CollectAxioms.State := {}
    for info in env.header.moduleData[idx.toNat]!.constants do
      let name := info.name
      if (Compiler.getImplementedBy? env name).isSome then logError m!"{mod}: implemented_by {name}"
      if isExtern env name then logError m!"{mod}: extern {name}"
      if Compiler.hasCSimpAttribute env name then logError m!"{mod}: csimp {name}"
      if compilerArtifact env info then continue
      if info.isUnsafe then logError m!"{mod}: unsafe {name}"
      if info.isPartial then logError m!"{mod}: partial {name}"
      if info matches .opaqueInfo _ then logError m!"{mod}: opaque {name}"
      if info.isTheorem then
        count := count + 1
        required := required.erase name
      let (_,next) := ((CollectAxioms.collect name).run env).run state
      unless next.axioms.all allowed.contains do
        throwError "{mod}: {name}: forbidden dependency in {next.axioms}"
      state := next
    for dep in state.axioms do dependencies := dependencies.insert dep
  unless count > 0 do throwError "Empty audit"
  unless required.isEmpty do throwError "Missing audited theorems {required}"
  logInfo m!"Audited {count} theorems. Dependencies: {dependencies.toList}"
