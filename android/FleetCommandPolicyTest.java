package jp.gacha.stock;

import java.util.HashMap;
import java.util.Map;

public final class FleetCommandPolicyTest {
    private static final Map<String,Object> idle=new HashMap<>(Map.ofEntries(
        Map.entry("fw","0.4"),Map.entry("boot",3),Map.entry("mono",0xf0000000L),Map.entry("sale","idle"),
        Map.entry("pending",false),Map.entry("menu",false),Map.entry("credit",0),
        Map.entry("stock",20),Map.entry("counted",true),Map.entry("storage",true),Map.entry("audit",false),Map.entry("reconcile",false),
        Map.entry("paused",true),Map.entry("gate",false),Map.entry("doneMs",5000)));
    private static int n;
    private static void eq(Object actual,Object expected){
        n++;
        if(!java.util.Objects.equals(actual,expected))throw new AssertionError("expected "+expected+" got "+actual);
    }
    private static void verify(String kind, Map<String,Object> p, Map<String,Object> s, long age, String expected){
        FleetCommandPolicy.Decision d=FleetCommandPolicy.command(kind,p::get,true,age,s::get);
        eq(d.command!=null?d.command:d.result,expected);
    }
    private static Map<String,Object> mod(String k,Object v){
        Map<String,Object> s=new HashMap<>(idle);s.put(k,v);return s;
    }
    public static void main(String[] args){
        Map<String,Object> set=Map.of("set",0,"expectedStock",20), add=Map.of("add",5,"expectedStock",20);
        verify("stock",set,idle,4999,"RECONCILE 0");
        verify("stock",add,idle,0,"ADD 5");
        verify("stock",add,idle,5000,"not_idle");
        verify("stock",add,mod("stock",19),0,"stale_stock");
        verify("stock",add,mod("audit",true),0,"not_idle");
        verify("stock",add,mod("reconcile",true),0,"not_idle");
        verify("stock",add,mod("counted",false),0,"not_idle");
        verify("stock",set,mod("pending",true),0,"not_idle");
        verify("stock",set,mod("menu",true),0,"not_idle");
        verify("stock",set,mod("credit",1),0,"not_idle");
        verify("stock",set,mod("sale","candidate"),0,"not_idle");
        verify("stock",set,mod("paused",false),0,"not_idle");
        verify("stock",set,mod("gate",true),0,"not_idle");
        verify("stock",set,mod("storage",false),0,"not_idle");
        verify("stock",Map.of("add",2,"expectedStock",9999),mod("stock",9999),0,"invalid_command");
        verify("stock",Map.of("set",5,"add",2,"expectedStock",20),idle,0,"invalid_command");
        verify("stock",Map.of("set",5),idle,0,"invalid_command");
        verify("stock",Map.of("set","5","expectedStock",20),idle,0,"invalid_command");
        verify("stock",Map.of("set",5d,"expectedStock",20),idle,0,"invalid_command");
        verify("stock",Map.of("set",-1,"expectedStock",20),idle,0,"invalid_command");
        verify("stock",Map.of("add",0,"expectedStock",20),idle,0,"invalid_command");
        verify("pause",Map.of("paused",true),idle,0,"PAUSE 1");
        verify("pause",Map.of("paused",false),idle,0,"PAUSE 0");
        verify("pause",Map.of("paused","false"),idle,0,"invalid_command");
        verify("done",Map.of("seconds",5),idle,0,"DONE 5");
        verify("done",Map.of("seconds",600),idle,0,"DONE 600");
        verify("done",Map.of("seconds",601),idle,0,"invalid_command");
        verify("done",Map.of("ms",5000),idle,0,"invalid_command");
        verify("done",Map.of("seconds",5),mod("fw","0.7"),0,"not_idle");
        eq(FleetCommandPolicy.capable("done",false,10,idle::get),false);
        eq(FleetCommandPolicy.capable("done",true,10,idle::get),true);
        eq(FleetCommandPolicy.capable("stock",true,10,mod("stock","20")::get),false);
        System.out.println("PASS: "+n+" policy checks; no Android, USB, network, or writes");
    }
}
