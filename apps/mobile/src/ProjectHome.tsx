import { usageWindows } from "@codex-board/protocol";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { colors } from "./theme";
import { MobileIcon } from "./MobileIcon";
import { MobileActionSheet } from "./MobileActionSheet";

interface ProjectChoice { key: string; label: string; cwd: string; count: number; boardCount: number; }
export function ProjectHome({ projects, archivedProjects, totalCount, loading, refreshing, connected, lastProject, onOpen, onRename, onArchive, onSetArchived, onCreate, onNewGeneralChat, onRefresh, usage }: {
  projects: ProjectChoice[];
  archivedProjects: ProjectChoice[];
  totalCount: number;
  loading: boolean;
  refreshing: boolean;
  connected: boolean;
  lastProject: string;
  onOpen: (key: string) => void;
  onRename: (project: ProjectChoice) => void;
  onArchive: (project: ProjectChoice) => void;
  onSetArchived: (project: ProjectChoice, archived: boolean) => void;
  onCreate: () => void;
  onNewGeneralChat: () => void;
  onRefresh: () => void;
  usage: unknown;
}) {
  const [query,setQuery]=useState("");
  const [actions,setActions]=useState<ProjectChoice|null>(null);
  const [usageOpen, setUsageOpen] = useState(false);
  const [archivedOpen,setArchivedOpen]=useState(false);
  const visible=projects.filter(project=>`${project.label} ${project.cwd}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const last=projects.find(project=>project.key===lastProject);
  const archivedVisible=archivedProjects.filter(project=>`${project.label} ${project.cwd}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <View style={styles.page}>
    <View style={styles.header}>
      <View style={styles.heading}><Text style={styles.title}>Projects</Text><View style={styles.connection}><View style={[styles.dot,{backgroundColor:connected?colors.success:colors.warning}]}/><Text style={styles.connectionText}>{connected?"Connected to your PC":"Reconnecting…"}</Text></View></View>
      <Pressable style={styles.create} onPress={onCreate} disabled={loading} accessibilityRole="button" accessibilityLabel="Create project"><MobileIcon name="plus" size={24} color="white"/></Pressable>
    </View>
    <View style={styles.search}><MobileIcon name="search" color={colors.textMuted}/><TextInput style={styles.input} placeholder="Find a project" value={query} onChangeText={setQuery} placeholderTextColor={colors.textSoft}/>{query?<Pressable style={styles.clear} onPress={()=>setQuery("")} accessibilityRole="button" accessibilityLabel="Clear search"><MobileIcon name="x-circle" color={colors.textMuted}/></Pressable>:null}</View>
    <Pressable style={styles.generalCreate} onPress={onNewGeneralChat} accessibilityRole="button" accessibilityLabel="New general chat"><MobileIcon name="message-square" size={19} color={colors.primary}/><Text style={styles.generalCreateText}>New general chat</Text><MobileIcon name="plus" size={18} color={colors.primary}/></Pressable>
    <FlatList data={visible} keyExtractor={item=>item.key} style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" refreshing={refreshing} onRefresh={onRefresh}
      ListHeaderComponent={!query&&last?<Pressable style={styles.resume} onPress={()=>onOpen(last.key)} accessibilityRole="button"><View style={styles.resumeCopy}><Text style={styles.resumeLabel}>LAST WORKSPACE</Text><Text style={styles.resumeTitle} numberOfLines={1}>{last.label}</Text></View><Text style={styles.resumeAction}>Continue</Text><MobileIcon name="arrow-right" size={18} color={colors.primary}/></Pressable>:null}
      ListEmptyComponent={<View style={styles.empty}>{loading?<ActivityIndicator color={colors.primary}/>:<MobileIcon name="folder" size={34} color={colors.textSoft}/>}<Text style={styles.emptyTitle}>{loading?"Loading projects…":query?"No matching projects":"Your workspace starts here"}</Text><Text style={styles.emptyText}>{query?"Try a different name or folder.":"Add a working folder to organize its conversations."}</Text>{!loading&&!query&&<Pressable style={styles.emptyButton} onPress={onCreate}><Text style={styles.emptyButtonText}>Create project</Text></Pressable>}</View>}
      renderItem={({item})=><View style={styles.project}>
        <Pressable style={styles.projectMain} onPress={()=>onOpen(item.key)} accessibilityRole="button" accessibilityLabel={`Open ${item.label}`}>
          <View style={styles.projectIcon}><MobileIcon name="folder" size={23} color={colors.primary}/></View>
          <View style={styles.projectCopy}><Text style={styles.projectName} numberOfLines={1}>{item.label}</Text><Text style={styles.projectMeta}>{item.boardCount} project {item.boardCount===1?"task":"tasks"}{item.count>item.boardCount?` · ${item.count-item.boardCount} customer ${item.count-item.boardCount===1?"task":"tasks"}`:""}</Text><Text style={styles.path} numberOfLines={1} ellipsizeMode="middle">{item.cwd}</Text></View>
        </Pressable>
        <Pressable style={styles.projectAction} onPress={()=>setActions(item)} accessibilityRole="button" accessibilityLabel={`Actions for ${item.label}`}><MobileIcon name="more-horizontal" color={colors.textMuted}/></Pressable>
      </View>}
      ListFooterComponent={!loading?<View style={styles.footer}><Pressable style={styles.overview} onPress={()=>onOpen("__all_projects__")} accessibilityRole="button"><MobileIcon name="grid" color={colors.textMuted}/><View style={styles.projectCopy}><Text style={styles.overviewTitle}>General</Text><Text style={styles.projectMeta}>{totalCount} tasks · All and Favorites</Text></View><MobileIcon name="chevron-right" color={colors.textMuted} size={18}/></Pressable><Pressable style={styles.archiveHeading} onPress={()=>setArchivedOpen(value=>!value)} accessibilityRole="button" accessibilityState={{expanded:archivedOpen}}><MobileIcon name="archive" size={18} color={colors.textMuted}/><Text style={styles.archiveTitle}>Archived projects ({archivedProjects.length})</Text><MobileIcon name={archivedOpen?"chevron-up":"chevron-down"} size={18} color={colors.textMuted}/></Pressable>{archivedOpen&&(archivedVisible.length?archivedVisible.map(item=><View style={styles.archivedRow} key={item.key}><Text style={styles.archivedName} numberOfLines={1}>{item.label}</Text><Pressable style={styles.restoreButton} onPress={()=>onSetArchived(item,false)} accessibilityRole="button" accessibilityLabel={`Restore project ${item.label}`}><MobileIcon name="rotate-ccw" size={17} color={colors.primary}/><Text style={styles.restoreText}>Restore</Text></Pressable><Pressable style={styles.archivedActions} onPress={()=>setActions(item)} accessibilityRole="button" accessibilityLabel={`Actions for ${item.label}`}><MobileIcon name="more-horizontal" size={19} color={colors.textMuted}/></Pressable></View>):<Text style={styles.archiveEmpty}>{query?"No matching archived projects":"No archived projects"}</Text>)}<View style={styles.usagePanel}>
        <Pressable style={styles.archiveHeading} onPress={() => setUsageOpen(open => !open)} accessibilityRole="button" accessibilityState={{ expanded: usageOpen }}>
          <Text style={styles.archiveTitle}>Usage</Text>
          <MobileIcon name={usageOpen ? "chevron-up" : "chevron-down"} color={colors.textMuted} />
        </Pressable>
        {usageOpen && usageWindows(usage).map(({ key, label, remaining, reset }) => (
          <View key={key} style={styles.usageRow}>
            <Text style={styles.overviewTitle}>{label} · {remaining === null ? "Unavailable" : remaining + "% left"}</Text>
            {reset && <Text style={styles.projectMeta}>Resets {reset}</Text>}
          </View>
        ))}
      </View></View>:null}/>
    {actions&&<MobileActionSheet title={actions.label} onClose={()=>setActions(null)} actions={[
      ...(!archivedProjects.some(project=>project.key===actions.key)?[{label:"Open project",icon:"folder" as const,onPress:()=>onOpen(actions.key)}]:[]),
      {label:"Rename project",icon:"edit-2",onPress:()=>onRename(actions)},
      {label:archivedProjects.some(project=>project.key===actions.key)?"Restore project":"Archive project",icon:archivedProjects.some(project=>project.key===actions.key)?"rotate-ccw":"archive",onPress:()=>onSetArchived(actions,!archivedProjects.some(project=>project.key===actions.key))},
      {label:`Remove project${actions.count ? ` · archive ${actions.count} conversations` : ""}`,icon:"trash-2",destructive:true,onPress:()=>onArchive(actions)},
    ]}/>}
  </View>;
}

const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:colors.background},header:{minHeight:100,paddingHorizontal:20,paddingVertical:20,flexDirection:"row",alignItems:"center",gap:12},heading:{flex:1,minWidth:0},title:{fontSize:30,fontWeight:"700",letterSpacing:-1,color:colors.text},connection:{marginTop:7,flexDirection:"row",alignItems:"center",gap:6},dot:{width:7,height:7,borderRadius:4},connectionText:{fontSize:12,color:colors.textMuted},create:{width:48,height:48,alignItems:"center",justifyContent:"center",borderRadius:15,backgroundColor:colors.ink},
  search:{marginHorizontal:16,marginBottom:16,minHeight:48,paddingLeft:14,flexDirection:"row",alignItems:"center",gap:10,borderWidth:1,borderColor:colors.border,borderRadius:14,backgroundColor:colors.surface},input:{flex:1,minWidth:0,paddingVertical:12,paddingRight:12,fontSize:14,color:colors.text},clear:{width:44,height:44,alignItems:"center",justifyContent:"center"},
  list:{flex:1},listContent:{paddingHorizontal:16,paddingBottom:20},resume:{minHeight:84,marginBottom:20,padding:16,flexDirection:"row",alignItems:"center",gap:10,borderRadius:18,backgroundColor:colors.primarySoft},resumeCopy:{flex:1,minWidth:0},resumeLabel:{fontSize:10,fontWeight:"700",letterSpacing:.8,color:colors.primary},resumeTitle:{marginTop:6,fontSize:16,fontWeight:"600",color:colors.text},resumeAction:{fontSize:13,fontWeight:"600",color:colors.primary},
  project:{minHeight:98,marginBottom:10,flexDirection:"row",alignItems:"center",borderWidth:1,borderColor:colors.border,borderRadius:18,backgroundColor:colors.surface},projectMain:{flex:1,minWidth:0,padding:16,paddingRight:0,flexDirection:"row",alignItems:"center",gap:13},projectIcon:{width:44,height:44,alignItems:"center",justifyContent:"center",borderRadius:13,backgroundColor:colors.primarySoft},projectCopy:{flex:1,minWidth:0},projectName:{fontSize:17,fontWeight:"600",color:colors.text},projectMeta:{marginTop:5,fontSize:12,color:colors.textMuted},path:{marginTop:5,fontSize:10,color:colors.textSoft},projectAction:{width:48,height:56,alignItems:"center",justifyContent:"center"},
  footer:{marginTop:12},overview:{minHeight:76,padding:14,flexDirection:"row",alignItems:"center",gap:13,borderRadius:16,borderWidth:1,borderColor:colors.border},overviewTitle:{fontSize:14,fontWeight:"600",color:colors.text},generalCreate:{marginHorizontal:16,marginBottom:12,minHeight:48,paddingHorizontal:14,flexDirection:"row",alignItems:"center",gap:10,borderWidth:1,borderColor:colors.border,borderRadius:14,backgroundColor:colors.surface},generalCreateText:{flex:1,fontSize:14,fontWeight:"600",color:colors.text},usagePanel:{marginTop:16,borderWidth:1,borderColor:colors.border,borderRadius:14},usageRow:{paddingHorizontal:14,paddingBottom:14,gap:5},
  archiveHeading:{minHeight:50,marginTop:16,paddingHorizontal:14,flexDirection:"row",alignItems:"center",gap:10,borderTopWidth:1,borderColor:colors.border},archiveTitle:{flex:1,fontSize:14,fontWeight:"600",color:colors.textMuted},archivedRow:{minHeight:54,marginBottom:6,paddingHorizontal:12,flexDirection:"row",alignItems:"center",gap:8,borderWidth:1,borderColor:colors.border,borderRadius:12,backgroundColor:colors.surface},archivedName:{flex:1,minWidth:0,fontSize:14,fontWeight:"600",color:colors.text},restoreButton:{minHeight:40,flexDirection:"row",alignItems:"center",gap:5,paddingHorizontal:4},restoreText:{fontSize:12,fontWeight:"600",color:colors.primary},archivedActions:{width:38,height:42,alignItems:"center",justifyContent:"center"},archiveEmpty:{padding:14,fontSize:12,color:colors.textMuted},
  empty:{minHeight:220,padding:24,alignItems:"center",justifyContent:"center"},emptyTitle:{marginTop:16,fontSize:17,fontWeight:"700",color:colors.text},emptyText:{marginTop:8,fontSize:13,lineHeight:20,textAlign:"center",color:colors.textMuted},emptyButton:{marginTop:16,minHeight:48,paddingHorizontal:20,justifyContent:"center",borderRadius:14,backgroundColor:colors.ink},emptyButtonText:{color:"white",fontSize:14,fontWeight:"600"},
});
