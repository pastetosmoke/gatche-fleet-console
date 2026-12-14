package jp.gacha.stock;
public final class HidAutoPolicyTest {
    private static void check(String expected,Object on,boolean usb,long age,Object fw,Object current,Object sale,Object pending,Object credit,Object menu){
        String found=HidAutoPolicy.command(on,usb,age,fw,current,sale,pending,credit,menu);
        if(!java.util.Objects.equals(expected,found)) throw new AssertionError("expected "+expected+" got "+found);
    }
    public static void main(String[] ignored){
        check("HIDAUTO 1",true,true,0,"0.4",false,"idle",false,0,false);
        check("HIDAUTO 0",false,true,4999,"0.4",true,"idle",false,0L,false);
        check(null,true,true,5000,"0.4",false,"idle",false,0,false);
        check(null,true,true,-1,"0.4",false,"idle",false,0,false);
        check(null,true,false,1,"0.4",false,"idle",false,0,false);
        check(null,true,true,1,"0.3",false,"idle",false,0,false);
        check(null,true,true,1,"0.4",null,"idle",false,0,false);
        check(null,true,true,1,"0.4",false,"waiting",false,0,false);
        check(null,true,true,1,"0.4",false,"countdown",false,0,false);
        check(null,true,true,1,"0.4",false,"idle",true,0,false);
        check(null,true,true,1,"0.4",false,"idle",false,1,false);
        check(null,true,true,1,"0.4",false,"idle",false,0,true);
        check(null,true,true,1,"0.4",false,"idle",false,"0",false);
        check(null,"true",true,1,"0.4",false,"idle",false,0,false);
        check(null,null,true,1,"0.4",false,"idle",false,0,false);
        if (!HidAutoPolicy.capable(true,1,"0.4",false,"waiting",true,0,false)) throw new AssertionError("temporary busy state must still advertise compatible firmware");
        if (HidAutoPolicy.capable(true,1,"0.4",false,"idle",false,0,null)) throw new AssertionError("missing menu state");
        System.out.println("PASS: 17 capability and command checks");
    }
}
