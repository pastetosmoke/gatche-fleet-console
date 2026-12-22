package jp.gacha.stock;
public class WallTimingTest {
 static void eq(long a,long b){if(a!=b)throw new AssertionError(a+" != "+b);}
 public static void main(String[] args){
  long e=1800000000000L;
  WallTiming a=new WallTiming(),b=new WallTiming();
  a.sample(100,140,e-200); b.sample(7109,7191,e-170);
  eq(a.position(210,e,3000),-1);
  eq(a.position(400,e,3000),80);
  eq(b.position(7400,e,3000),80);
  eq(a.position(3400,e,3000),80);
  eq(WallTiming.drift(2970,30,3000),60);
  if(a.sample(500,1900,e))throw new AssertionError("accepted noisy clock");
  eq(a.position(601001,e,3000),-1);
  WallTiming c=new WallTiming();
  c.sample(1000,1070,e+1035);
  eq(c.shift(31000,31530,e+31035),-15); // a slow answer barely moves the clock
  System.out.println("PASS staggered monotonic clocks, shared timeline, modular loop, bad timing and expiry");
 }
}
