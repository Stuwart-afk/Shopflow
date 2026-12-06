import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../api";
import { formatPeso } from "../theme";

export default function BookServiceScreen({ navigation }: any) {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [vehicle, setVehicle] = useState<any>();
  const [selected, setSelected] = useState<any[]>([]);
  const [categoryId, setCategoryId] = useState("all");
  const [notes, setNotes] = useState("");
  const [showGuidance, setShowGuidance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    try {
      const [v, s, c] = await Promise.all([api.getVehicles(), api.getServices(), api.getServiceCategories()]);
      setVehicles(v); setVehicle(v[0]); setServices(s); setCategories(c);
    } catch { setError("We could not load the catalog. Check your connection and try again."); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const visible = useMemo(() => categoryId === "all" ? services : services.filter((s) => s.category_id === categoryId || s.category?.id === categoryId), [services, categoryId]);
  const totalMinutes = selected.reduce((n, s) => n + Number(s.estimated_duration_minutes || 0), 0);
  const totalPrice = selected.reduce((n, s) => n + Number(s.labor_price ?? s.price ?? 0), 0);
  const toggle = (item: any) => setSelected((old) => old.some((s) => s.id === item.id) ? old.filter((s) => s.id !== item.id) : [...old, item]);
  if (loading) return <View style={styles.center}><ActivityIndicator color="#245FF2" size="large" /></View>;
  return <View style={styles.screen}>
    <Header code="CUSTOMER / C06" />
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>What can we help with?</Text><Text style={styles.step}>BOOK A SERVICE / 01 OF 03</Text>
      {error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={load}><Text style={styles.retry}>Try again</Text></TouchableOpacity></View> : null}
      <View style={styles.card}><Text style={styles.cardTitle}>Selected vehicle</Text>{vehicle ? <View style={styles.vehicle}><View style={styles.iconBox}><Ionicons name="car" size={25} color="#245FF2" /></View><View><Text style={styles.name}>{vehicle.make} {vehicle.model}</Text><Text style={styles.muted}>{vehicle.year} · {vehicle.plate_number}</Text></View></View> : <Text style={styles.muted}>Add a vehicle first.</Text>}<TouchableOpacity onPress={() => vehicle ? setVehicle(vehicles[(vehicles.indexOf(vehicle) + 1) % vehicles.length]) : navigation.navigate("AddVehicle")}><Text style={styles.link}>{vehicle ? "Change vehicle⌄" : "Add a vehicle →"}</Text></TouchableOpacity></View>
      <TouchableOpacity style={styles.guidance} onPress={() => setShowGuidance(!showGuidance)}><Ionicons name="help-circle-outline" size={22} color="#245FF2" /><View style={{ flex: 1, marginLeft: 10 }}><Text style={styles.name}>Not sure what service you need?</Text><Text style={styles.muted}>Tell us what you noticed and an advisor can guide you.</Text></View><Ionicons name={showGuidance ? "chevron-up" : "chevron-down"} size={18} color="#64748B" /></TouchableOpacity>
      {showGuidance ? <View style={styles.guidanceBox}><Text style={styles.muted}>Choose a concern to share with the workshop. This does not diagnose your vehicle or approve repairs.</Text><View style={styles.chips}>{["Warning light", "Unusual noise", "Vibration", "Routine maintenance"].map((x) => <TouchableOpacity key={x} style={styles.chip} onPress={() => setNotes((n) => n ? `${n}; ${x}` : x)}><Text style={styles.chipText}>{x}</Text></TouchableOpacity>)}</View></View> : null}
      <Text style={styles.section}>Browse services</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}><TouchableOpacity style={[styles.filter, categoryId === "all" && styles.filterActive]} onPress={() => setCategoryId("all")}><Text style={categoryId === "all" ? styles.filterTextActive : styles.filterText}>All</Text></TouchableOpacity>{categories.map((c) => <TouchableOpacity key={c.id} style={[styles.filter, categoryId === c.id && styles.filterActive]} onPress={() => setCategoryId(c.id)}><Text style={categoryId === c.id ? styles.filterTextActive : styles.filterText}>{c.name}</Text></TouchableOpacity>)}</ScrollView>
      {visible.map((item) => { const on = selected.some((s) => s.id === item.id); return <TouchableOpacity key={item.id} style={[styles.service, on && styles.selected]} onPress={() => toggle(item)}><Ionicons name="construct-outline" size={23} color="#245FF2" /><View style={styles.serviceCopy}><Text style={styles.name}>{item.name}</Text><Text style={styles.muted}>{item.description || "Automotive service and inspection."}</Text><Text style={styles.duration}>{item.estimated_duration_minutes} min · Catalog labor {formatPeso(item.labor_price ?? item.price ?? 0)}</Text></View><Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={22} color={on ? "#245FF2" : "#94A3B8"} /></TouchableOpacity>; })}
      <View style={styles.review}><Text style={styles.cardTitle}>Review selected services</Text>{selected.length ? selected.map((s) => <Text key={s.id} style={styles.muted}>✓ {s.name}</Text>) : <Text style={styles.muted}>Select one or more services to continue.</Text>}<Text style={styles.summary}>{selected.length} service{selected.length === 1 ? "" : "s"} · {totalMinutes} min · Catalog labor {formatPeso(totalPrice)}</Text></View>
      <Text style={styles.section}>Customer concerns (optional)</Text><TextInput value={notes} onChangeText={setNotes} maxLength={1000} multiline placeholder="Describe symptoms or anything the advisor should know" placeholderTextColor="#94A3B8" style={styles.notesInput} />
      <Text style={styles.note}>Your selections are booking requests. Final recommendations and prices may change after inspection. Approved repairs still require a separate estimate and your approval.</Text>
      <TouchableOpacity style={[styles.primary, (!vehicle || !selected.length) && styles.disabled]} disabled={!vehicle || !selected.length} onPress={() => navigation.navigate("PickTime", { vehicle, service: selected[0], services: selected, service_ids: selected.map((s) => s.id), notes: notes.trim() })}><Text style={styles.primaryText}>Continue to date & time →</Text></TouchableOpacity>
    </ScrollView>
  </View>;
}
export function Header({ code }: { code: string }) { return <View style={styles.header}><Ionicons name="construct-outline" size={25} color="#245FF2" /><Text style={styles.brand}>ShopFlow.</Text><Text style={styles.code}>{code}</Text></View>; }
const styles = StyleSheet.create({ screen:{flex:1,backgroundColor:"#F3F8FC"},center:{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:"#F3F8FC"},header:{height:76,backgroundColor:"#fff",flexDirection:"row",alignItems:"center",paddingHorizontal:24,borderBottomWidth:1,borderBottomColor:"#EEF2F7"},brand:{fontSize:20,fontWeight:"700",color:"#17253C",marginLeft:8},code:{marginLeft:"auto",fontSize:9,fontWeight:"700",color:"#64748B"},content:{padding:22,paddingBottom:38},title:{fontSize:26,fontWeight:"700",color:"#17253C"},step:{fontSize:11,color:"#64748B",marginTop:2,marginBottom:14},error:{backgroundColor:"#FEF2F2",borderRadius:10,padding:12,marginBottom:12},errorText:{color:"#B91C1C",fontSize:12},retry:{color:"#245FF2",fontSize:12,fontWeight:"700",marginTop:7},card:{backgroundColor:"#fff",borderRadius:14,borderWidth:1,borderColor:"#E1E7EF",padding:14},cardTitle:{fontWeight:"700",color:"#17253C",fontSize:15,marginBottom:10},vehicle:{flexDirection:"row",alignItems:"center"},iconBox:{width:46,height:46,borderRadius:10,backgroundColor:"#EAF0FF",alignItems:"center",justifyContent:"center",marginRight:12},name:{fontWeight:"700",fontSize:14,color:"#17253C"},muted:{color:"#64748B",fontSize:11,marginTop:4},link:{color:"#245FF2",fontSize:11,marginTop:12},guidance:{backgroundColor:"#EEF4FF",borderRadius:12,padding:14,marginTop:12,flexDirection:"row",alignItems:"center"},guidanceBox:{backgroundColor:"#fff",padding:14,borderBottomLeftRadius:12,borderBottomRightRadius:12},chips:{flexDirection:"row",flexWrap:"wrap",gap:7,marginTop:10},chip:{borderWidth:1,borderColor:"#B9CCFF",borderRadius:16,paddingHorizontal:10,paddingVertical:7},chipText:{color:"#245FF2",fontSize:11,fontWeight:"700"},section:{fontSize:16,fontWeight:"700",color:"#17253C",marginTop:16,marginBottom:10},filter:{borderRadius:16,borderWidth:1,borderColor:"#D7DFEA",paddingHorizontal:12,paddingVertical:8,marginRight:7,backgroundColor:"#fff"},filterActive:{backgroundColor:"#245FF2",borderColor:"#245FF2"},filterText:{fontSize:11,color:"#64748B"},filterTextActive:{fontSize:11,color:"#fff",fontWeight:"700"},service:{backgroundColor:"#fff",borderRadius:12,borderWidth:1,borderColor:"#E1E7EF",padding:14,flexDirection:"row",alignItems:"center",marginBottom:10},selected:{borderColor:"#245FF2",backgroundColor:"#F2F6FF"},serviceCopy:{flex:1,marginHorizontal:12},duration:{fontSize:11,color:"#245FF2",fontWeight:"700",marginTop:7},review:{backgroundColor:"#fff",borderRadius:12,padding:14,borderWidth:1,borderColor:"#D7DFEA"},summary:{fontSize:12,color:"#17253C",fontWeight:"700",marginTop:10},notesInput:{backgroundColor:"#fff",borderColor:"#E1E7EF",borderRadius:10,borderWidth:1,color:"#17253C",minHeight:80,padding:12,textAlignVertical:"top"},note:{fontSize:11,color:"#64748B",lineHeight:16,marginVertical:8},primary:{backgroundColor:"#245FF2",height:48,borderRadius:8,alignItems:"center",justifyContent:"center",marginTop:8},primaryText:{color:"#fff",fontWeight:"700",fontSize:14},disabled:{opacity:.5}});
