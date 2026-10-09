package site.proxicore.point;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Bundle;
import android.view.Surface;
import android.view.WindowManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Exposes Android's fused rotation-vector sensor to the web layer.
 *
 * This is deliberately a scanner orientation, not a BLE direction-finding
 * implementation. Generic BLE advertisements have no target bearing unless the
 * peripheral and receiver support Bluetooth direction finding / AoA.
 */
@CapacitorPlugin(name = "PointHeading")
public class PointHeadingPlugin extends Plugin implements SensorEventListener {
    private SensorManager sensorManager;
    private Sensor rotationVector;
    private boolean watching = false;

    private final float[] rotationMatrix = new float[9];
    private final float[] remappedMatrix = new float[9];
    private final float[] orientation = new float[3];

    @Override
    public void load() {
        sensorManager = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            rotationVector = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (sensorManager == null || rotationVector == null) {
            call.reject("This device does not expose a fused rotation-vector sensor.");
            return;
        }
        if (!watching) {
            watching = sensorManager.registerListener(this, rotationVector, SensorManager.SENSOR_DELAY_GAME);
        }
        if (!watching) {
            call.reject("Unable to start the heading sensor.");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopWatching();
        call.resolve();
    }

    @Override
    protected void handleOnPause() {
        stopWatching();
    }

    @Override
    protected void handleOnDestroy() {
        stopWatching();
    }

    private void stopWatching() {
        if (sensorManager != null && watching) {
            sensorManager.unregisterListener(this);
        }
        watching = false;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event.sensor.getType() != Sensor.TYPE_ROTATION_VECTOR) return;

        SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values);
        int xAxis = SensorManager.AXIS_X;
        int yAxis = SensorManager.AXIS_Y;
        int rotation = Surface.ROTATION_0;
        try {
            WindowManager wm = (WindowManager) getActivity().getSystemService(Context.WINDOW_SERVICE);
            if (wm != null) rotation = wm.getDefaultDisplay().getRotation();
        } catch (Exception ignored) {
            // Portrait mapping remains a safe fallback.
        }
        switch (rotation) {
            case Surface.ROTATION_90:
                xAxis = SensorManager.AXIS_Y;
                yAxis = SensorManager.AXIS_MINUS_X;
                break;
            case Surface.ROTATION_180:
                xAxis = SensorManager.AXIS_MINUS_X;
                yAxis = SensorManager.AXIS_MINUS_Y;
                break;
            case Surface.ROTATION_270:
                xAxis = SensorManager.AXIS_MINUS_Y;
                yAxis = SensorManager.AXIS_X;
                break;
            default:
                break;
        }
        if (SensorManager.remapCoordinateSystem(rotationMatrix, xAxis, yAxis, remappedMatrix)) {
            SensorManager.getOrientation(remappedMatrix, orientation);
        } else {
            SensorManager.getOrientation(rotationMatrix, orientation);
        }

        // Android orientation azimuth is clockwise from magnetic north.
        double value = Math.toDegrees(orientation[0]);
        if (!Double.isFinite(value)) return;
        double heading = (value + 360d) % 360d;

        JSObject sample = new JSObject();
        sample.put("heading", heading);
        sample.put("accuracy", event.accuracy);
        notifyListeners("heading", sample);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // Each sensor sample already carries its current accuracy value.
    }
}
